package handlers

import (
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"reflect"
	"regexp"
	"strconv"
	"strings"

	"warehouse-report-monitoring/internal/database"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// ResourceHandler provides generic CRUD operations for any GORM model
type ResourceHandler[T any] struct {
	Name string
}

// NewResource creates a new ResourceHandler for a given model type
func NewResource[T any](name string) *ResourceHandler[T] {
	return &ResourceHandler[T]{Name: name}
}

// injectUpdatedBy reads the raw request body, injects updated_by from JWT, and binds to item
func injectUpdatedBy[T any](c *gin.Context, item *T) error {
	body, err := io.ReadAll(c.Request.Body)
	if err != nil {
		return err
	}
	// Parse into a generic map so we can inject updated_by
	var raw map[string]interface{}
	if err := json.Unmarshal(body, &raw); err != nil {
		return err
	}
	username := c.GetString("username")
	if username != "" {
		raw["updated_by"] = username
	}
	// Re-marshal with updated_by injected, then bind to typed struct
	enriched, err := json.Marshal(raw)
	if err != nil {
		return err
	}
	return json.Unmarshal(enriched, item)
}

// getSearchColumns returns json tags for string fields in a struct
func getSearchColumns(t interface{}) []string {
	var cols []string
	val := reflect.TypeOf(t).Elem()
	for i := 0; i < val.NumField(); i++ {
		field := val.Field(i)
		// We only search string fields generically
		if field.Type.Kind() == reflect.String {
			jsonTag := field.Tag.Get("json")
			if jsonTag != "" && jsonTag != "-" {
				cols = append(cols, strings.Split(jsonTag, ",")[0])
			}
		}
	}
	return cols
}

// hasJSONField returns true if the struct has a field with the given JSON tag name
func hasJSONField(t interface{}, jsonName string) bool {
	val := reflect.TypeOf(t).Elem()
	for i := 0; i < val.NumField(); i++ {
		jsonTag := val.Field(i).Tag.Get("json")
		if jsonTag != "" && strings.Split(jsonTag, ",")[0] == jsonName {
			return true
		}
	}
	return false
}

func applyResourceFilters[T any](c *gin.Context, query *gorm.DB) (*gorm.DB, bool) {
	hasFilters := false
	dateField := c.Query("dateField")
	startDate := c.Query("startDate")
	endDate := c.Query("endDate")
	if dateField != "" && startDate != "" && endDate != "" &&
		regexp.MustCompile(`^[a-zA-Z0-9_]+$`).MatchString(dateField) {
		query = query.Where(
			fmt.Sprintf("%s >= ? AND %s <= ?", dateField, dateField),
			startDate,
			endDate+" 23:59:59",
		)
		hasFilters = true
	}

	search := c.Query("search")
	if search != "" {
		cols := getSearchColumns(new(T))
		if len(cols) > 0 {
			var orConditions []string
			var args []interface{}
			searchTerm := "%" + search + "%"
			for _, col := range cols {
				orConditions = append(orConditions, fmt.Sprintf("%s LIKE ?", col))
				args = append(args, searchTerm)
			}
			if hasJSONField(new(T), "variance") {
				lower := strings.ToLower(search)
				if strings.Contains(lower, "shortage") {
					orConditions = append(orConditions, "variance < 0")
				}
				if strings.Contains(lower, "gain") {
					orConditions = append(orConditions, "variance > 0")
				}
				if strings.Contains(lower, "match") {
					orConditions = append(orConditions, "variance = 0")
				}
			}
			query = query.Where(strings.Join(orConditions, " OR "), args...)
			hasFilters = true
		}
	}

	for _, col := range getSearchColumns(new(T)) {
		if value := c.Query(col); value != "" {
			parts := strings.Split(value, ",")
			if len(parts) == 1 {
				query = query.Where(fmt.Sprintf("%s = ?", col), parts[0])
			} else {
				query = query.Where(fmt.Sprintf("%s IN ?", col), parts)
			}
			hasFilters = true
		}
		if value := c.Query("filter_" + col); value != "" {
			query = query.Where(fmt.Sprintf("%s LIKE ?", col), "%"+value+"%")
			hasFilters = true
		}
	}

	if hasJSONField(new(T), "variance") {
		if value := c.Query("remarks"); value != "" {
			var conditions []string
			for _, remark := range strings.Split(value, ",") {
				switch remark {
				case "Shortage":
					conditions = append(conditions, "variance < 0")
				case "Gain":
					conditions = append(conditions, "variance > 0")
				case "Match":
					conditions = append(conditions, "variance = 0")
				}
			}
			if len(conditions) > 0 {
				query = query.Where(strings.Join(conditions, " OR "))
				hasFilters = true
			}
		}
	}

	return query, hasFilters
}

func hasOnlySupportedResourceFilters[T any](c *gin.Context) bool {
	supported := map[string]bool{
		"dateField": true,
		"startDate": true,
		"endDate":   true,
		"search":    true,
	}
	for _, column := range getSearchColumns(new(T)) {
		supported[column] = true
		supported["filter_"+column] = true
	}
	if hasJSONField(new(T), "variance") {
		supported["remarks"] = true
	}
	for key := range c.Request.URL.Query() {
		if !supported[key] {
			return false
		}
	}
	return true
}

// List returns all records, with optional server-side pagination
func (h *ResourceHandler[T]) List(c *gin.Context) {
	pageStr := c.Query("page")

	// Legacy mode: if no page parameter, return everything as a flat array
	if pageStr == "" {
		var items []T
		if err := database.DB.Find(&items).Error; err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusOK, items)
		return
	}

	// Paginated mode
	page, _ := strconv.Atoi(pageStr)
	if page < 1 {
		page = 1
	}
	pageSize, _ := strconv.Atoi(c.Query("pageSize"))
	if pageSize < 1 {
		pageSize = 50
	}
	if pageSize > 100000 {
		pageSize = 100000
	}

	query, _ := applyResourceFilters[T](c, database.DB.Model(new(T)))

	// Count total before limit/offset
	var total int64
	query.Count(&total)

	// Apply limit, offset, and order
	offset := (page - 1) * pageSize
	var items []T
	if err := query.Order("id DESC").Offset(offset).Limit(pageSize).Find(&items).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"data":  items,
		"total": total,
	})
}

// Get returns a single record by ID
func (h *ResourceHandler[T]) Get(c *gin.Context) {
	id := c.Param("id")
	var item T
	if err := database.DB.First(&item, id).Error; err != nil {
		if err == gorm.ErrRecordNotFound {
			c.JSON(http.StatusNotFound, gin.H{"error": "Record not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, item)
}

// Create creates a new record
func (h *ResourceHandler[T]) Create(c *gin.Context) {
	var item T
	if err := injectUpdatedBy(c, &item); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if err := database.DB.Create(&item).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, item)
}

// Update updates an existing record by ID
func (h *ResourceHandler[T]) Update(c *gin.Context) {
	id := c.Param("id")
	var existing T
	if err := database.DB.First(&existing, id).Error; err != nil {
		if err == gorm.ErrRecordNotFound {
			c.JSON(http.StatusNotFound, gin.H{"error": "Record not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	if err := injectUpdatedBy(c, &existing); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if err := database.DB.Save(&existing).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, existing)
}

// Delete removes a record by ID
func (h *ResourceHandler[T]) Delete(c *gin.Context) {
	id := c.Param("id")
	var item T
	if err := database.DB.Delete(&item, id).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Deleted"})
}

// BulkDelete removes multiple records by IDs
func (h *ResourceHandler[T]) BulkDelete(c *gin.Context) {
	var req struct {
		IDs []uint `json:"ids"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	var item T
	if err := database.DB.Delete(&item, req.IDs).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"deleted": len(req.IDs)})
}

// BulkDeleteFiltered removes all records matching the same filters used by List.
func (h *ResourceHandler[T]) BulkDeleteFiltered(c *gin.Context) {
	var req struct {
		Confirm bool `json:"confirm"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if !req.Confirm {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Filtered delete requires confirm: true"})
		return
	}
	if !hasOnlySupportedResourceFilters[T](c) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "One or more active filters cannot be applied to a server-side delete"})
		return
	}

	query, hasFilters := applyResourceFilters[T](c, database.DB.Model(new(T)))
	if !hasFilters {
		c.JSON(http.StatusBadRequest, gin.H{"error": "At least one valid filter is required"})
		return
	}

	result := query.Delete(new(T))
	if result.Error != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": result.Error.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"deleted": result.RowsAffected})
}

// Sync truncates the table and re-inserts all data (for import/full sync)
// REQUIRES "confirm": true in request body to prevent accidental data loss
func (h *ResourceHandler[T]) Sync(c *gin.Context) {
	var req struct {
		Data    []T  `json:"data"`
		Confirm bool `json:"confirm"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	if !req.Confirm {
		// Count existing records to warn the user
		var existingCount int64
		database.DB.Model(new(T)).Count(&existingCount)
		c.JSON(http.StatusBadRequest, gin.H{
			"error":          "Sync requires confirm: true. This will DELETE all existing data and replace with new data.",
			"existing_count": existingCount,
			"new_count":      len(req.Data),
		})
		return
	}

	// Count existing records for logging
	var existingCount int64
	database.DB.Model(new(T)).Count(&existingCount)
	log.Printf("[SYNC] %s: replacing %d existing records with %d new records (by %s)",
		h.Name, existingCount, len(req.Data), c.GetString("username"))

	// Truncate + re-insert in a transaction
	err := database.DB.Transaction(func(tx *gorm.DB) error {
		// Delete all existing records (hard delete)
		if err := tx.Session(&gorm.Session{AllowGlobalUpdate: true}).Unscoped().Delete(new(T)).Error; err != nil {
			return err
		}
		// Insert all new records
		if len(req.Data) > 0 {
			if err := tx.Create(&req.Data).Error; err != nil {
				return err
			}
		}
		return nil
	})

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	log.Printf("[SYNC] %s: completed successfully (%d records)", h.Name, len(req.Data))
	c.JSON(http.StatusOK, gin.H{
		"synced":   len(req.Data),
		"total":    len(req.Data),
		"replaced": existingCount,
	})
}

// BatchImport appends data in batches of 500 (does NOT truncate existing data)
func (h *ResourceHandler[T]) BatchImport(c *gin.Context) {
	var req struct {
		Data []T `json:"data"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	if len(req.Data) == 0 {
		c.JSON(http.StatusOK, gin.H{"imported": 0})
		return
	}

	batchSize := 500
	total := 0

	err := database.DB.Transaction(func(tx *gorm.DB) error {
		for i := 0; i < len(req.Data); i += batchSize {
			end := i + batchSize
			if end > len(req.Data) {
				end = len(req.Data)
			}
			batch := req.Data[i:end]

			if h.Name == "locations" {
				if err := tx.Clauses(clause.OnConflict{
					Columns:   []clause.Column{{Name: "location"}},
					UpdateAll: true,
				}).Create(&batch).Error; err != nil {
					return err
				}
			} else {
				if err := tx.Create(&batch).Error; err != nil {
					return err
				}
			}

			total += len(batch)
		}
		return nil
	})

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"imported": total})
}

// Options returns distinct values for the requested string columns.
// Usage: GET /:resource/options?fields=brand,zone  →  { "brand": [...], "zone": [...] }
// This is a lightweight endpoint for building filter dropdowns without loading
// the whole table into the client.
func (h *ResourceHandler[T]) Options(c *gin.Context) {
	fieldsParam := c.Query("fields")
	if fieldsParam == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "fields parameter required"})
		return
	}
	result := gin.H{}
	for _, f := range strings.Split(fieldsParam, ",") {
		f = strings.TrimSpace(f)
		if !regexp.MustCompile(`^[a-zA-Z0-9_]+$`).MatchString(f) {
			continue
		}
		var values []string
		database.DB.Model(new(T)).
			Distinct(f).
			Where(fmt.Sprintf("%s <> ''", f)).
			Order(f).
			Pluck(f, &values)
		result[f] = values
	}
	c.JSON(http.StatusOK, result)
}

// RegisterRoutes registers all CRUD routes for this resource
func (h *ResourceHandler[T]) RegisterRoutes(rg *gin.RouterGroup) {
	rg.GET("", h.List)
	rg.GET("/options", h.Options)
	rg.GET("/:id", h.Get)
	rg.POST("", h.Create)
	rg.PUT("/:id", h.Update)
	rg.DELETE("/:id", h.Delete)
	rg.POST("/bulk-delete", h.BulkDelete)
	rg.POST("/bulk-delete-filtered", h.BulkDeleteFiltered)
	rg.POST("/sync", h.Sync)
	rg.POST("/import", h.BatchImport)
}
