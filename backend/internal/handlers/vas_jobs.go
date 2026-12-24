package handlers

import (
	"fmt"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"warehouse-report-monitoring/internal/database"
	"warehouse-report-monitoring/internal/models"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

var validVasJobTypes = map[string]bool{
	"Barcode":    true,
	"Hardbundle": true,
	"Bundling":   true,
	"Repacking":  true,
	"Sticker":    true,
	"Polybag":    true,
	"Other":      true,
}

var validVasJobItemTypes = map[string]bool{
	"Barang Jual": true,
	"Gimmick":     true,
}

type createVasJobRequest struct {
	VasType          string `json:"vas_type" binding:"required"`
	ItemType         string `json:"item_type" binding:"required"`
	Brand            string `json:"brand" binding:"required"`
	SkuCode          string `json:"sku_code" binding:"required"`
	ProductName      string `json:"product_name"`
	OriginalBarcode  string `json:"original_barcode"`
	NewBarcode       string `json:"new_barcode"`
	TargetQuantity   int    `json:"target_quantity" binding:"required,min=1"`
	AssignedOperator string `json:"assigned_operator" binding:"required"`
	Remarks          string `json:"remarks"`
}

type updateVasJobRequest struct {
	VasType          string     `json:"vas_type" binding:"required"`
	ItemType         string     `json:"item_type" binding:"required"`
	Brand            string     `json:"brand" binding:"required"`
	SkuCode          string     `json:"sku_code" binding:"required"`
	TargetQuantity   int        `json:"target_quantity" binding:"required,min=1"`
	AssignedOperator string     `json:"assigned_operator" binding:"required"`
	Remarks          string     `json:"remarks"`
	StartedAt        *time.Time `json:"started_at"`
	CompletedAt      *time.Time `json:"completed_at"`
}

type endVasJobRequest struct {
	ActualQuantity *int `json:"actual_quantity" binding:"required,min=0"`
}

func ListVasJobs(c *gin.Context) {
	var jobs []models.VasJob
	if err := database.DB.Order("id DESC").Find(&jobs).Error; err != nil {
		log.Printf("[VAS Jobs] failed to list jobs: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal memuat VAS Job Card"})
		return
	}
	c.JSON(http.StatusOK, jobs)
}

func CreateVasJob(c *gin.Context) {
	var req createVasJobRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Data VAS Job Card tidak valid"})
		return
	}
	req.VasType = strings.TrimSpace(req.VasType)
	if !validVasJobTypes[req.VasType] {
		c.JSON(http.StatusBadRequest, gin.H{"error": "VAS Type tidak valid"})
		return
	}
	req.ItemType = strings.TrimSpace(req.ItemType)
	if !validVasJobItemTypes[req.ItemType] {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Item Type tidak valid"})
		return
	}
	req.Brand = strings.TrimSpace(req.Brand)
	req.SkuCode = strings.TrimSpace(req.SkuCode)
	req.ProductName = strings.TrimSpace(req.ProductName)
	req.OriginalBarcode = strings.TrimSpace(req.OriginalBarcode)
	req.AssignedOperator = strings.TrimSpace(req.AssignedOperator)
	if req.Brand == "" || req.SkuCode == "" || req.AssignedOperator == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Brand, SKU, dan Operator wajib diisi"})
		return
	}

	createdBy, _ := c.Get("username")
	job := models.VasJob{
		VasType:          req.VasType,
		ItemType:         req.ItemType,
		Brand:            strings.TrimSpace(req.Brand),
		SkuCode:          strings.TrimSpace(req.SkuCode),
		ProductName:      strings.TrimSpace(req.ProductName),
		OriginalBarcode:  strings.TrimSpace(req.OriginalBarcode),
		NewBarcode:       strings.TrimSpace(req.NewBarcode),
		TargetQuantity:   req.TargetQuantity,
		AssignedOperator: strings.TrimSpace(req.AssignedOperator),
		Remarks:          strings.TrimSpace(req.Remarks),
		Status:           models.VasJobStatusWaiting,
		CreatedBy:        fmt.Sprint(createdBy),
		UpdatedBy:        fmt.Sprint(createdBy),
	}

	err := database.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&job).Error; err != nil {
			return err
		}
		jobID := fmt.Sprintf("VAS-%06d", job.ID)
		job.JobID = &jobID
		return tx.Model(&job).Update("job_id", jobID).Error
	})
	if err != nil {
		log.Printf("[VAS Jobs] failed to create job: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal membuat VAS Job Card"})
		return
	}
	c.JSON(http.StatusCreated, job)
}

func UpdateVasJob(c *gin.Context) {
	id, ok := parseVasJobID(c)
	if !ok {
		return
	}

	var req updateVasJobRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Data VAS Job Card tidak valid"})
		return
	}
	req.VasType = strings.TrimSpace(req.VasType)
	if !validVasJobTypes[req.VasType] {
		c.JSON(http.StatusBadRequest, gin.H{"error": "VAS Type tidak valid"})
		return
	}
	req.ItemType = strings.TrimSpace(req.ItemType)
	if !validVasJobItemTypes[req.ItemType] {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Item Type tidak valid"})
		return
	}
	req.Brand = strings.TrimSpace(req.Brand)
	req.SkuCode = strings.TrimSpace(req.SkuCode)
	req.AssignedOperator = strings.TrimSpace(req.AssignedOperator)
	if req.Brand == "" || req.SkuCode == "" || req.AssignedOperator == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Brand, SKU, dan Operator wajib diisi"})
		return
	}

	role := c.GetString("role")
	var existingJob models.VasJob
	if err := database.DB.First(&existingJob, id).Error; err != nil {
		if err == gorm.ErrRecordNotFound {
			c.JSON(http.StatusNotFound, gin.H{"error": "VAS Job Card tidak ditemukan"})
			return
		}
		log.Printf("[VAS Jobs] failed to read job %d before update: %v", id, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal memuat pekerjaan"})
		return
	}
	if role != "supervisor" {
		if existingJob.Status != models.VasJobStatusWaiting {
			c.JSON(http.StatusForbidden, gin.H{"error": "Hanya supervisor yang dapat mengedit job selain WAITING"})
			return
		}
	}

	updates := map[string]interface{}{
		"vas_type":          req.VasType,
		"item_type":         req.ItemType,
		"brand":             req.Brand,
		"sku_code":          req.SkuCode,
		"target_quantity":   req.TargetQuantity,
		"assigned_operator": req.AssignedOperator,
		"remarks":           strings.TrimSpace(req.Remarks),
		"updated_by":        c.GetString("username"),
	}
	if existingJob.Status == models.VasJobStatusCompleted {
		if role != "supervisor" || req.StartedAt == nil || req.CompletedAt == nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Supervisor wajib mengisi tanggal dan waktu mulai serta selesai"})
			return
		}
		if req.CompletedAt.Before(*req.StartedAt) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Waktu selesai tidak boleh sebelum waktu mulai"})
			return
		}
		updates["started_at"] = req.StartedAt
		updates["completed_at"] = req.CompletedAt
		updates["duration_seconds"] = int64(req.CompletedAt.Sub(*req.StartedAt).Seconds())
	} else if req.StartedAt != nil || req.CompletedAt != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Tanggal dan waktu hanya dapat diubah pada job COMPLETED"})
		return
	}

	result := database.DB.Model(&models.VasJob{}).
		Where("id = ? AND status = ?", id, existingJob.Status).
		Updates(updates)
	if result.Error != nil {
		log.Printf("[VAS Jobs] failed to update job %d: %v", id, result.Error)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal mengedit VAS Job Card"})
		return
	}
	if result.RowsAffected == 0 {
		writeVasJobStateError(c, id)
		return
	}

	var job models.VasJob
	if err := database.DB.First(&job, id).Error; err != nil {
		log.Printf("[VAS Jobs] failed to read updated job %d: %v", id, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal memuat pekerjaan"})
		return
	}
	c.JSON(http.StatusOK, job)
}

func StartVasJob(c *gin.Context) {
	id, ok := parseVasJobID(c)
	if !ok {
		return
	}

	username, _ := c.Get("username")
	startedAt := time.Now()
	result := database.DB.Model(&models.VasJob{}).
		Where("id = ? AND status = ?", id, models.VasJobStatusWaiting).
		Updates(map[string]interface{}{
			"status":     models.VasJobStatusInProgress,
			"started_at": startedAt,
			"updated_by": fmt.Sprint(username),
		})
	if result.Error != nil {
		log.Printf("[VAS Jobs] failed to start job %d: %v", id, result.Error)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal memulai pekerjaan"})
		return
	}
	if result.RowsAffected == 0 {
		writeVasJobStateError(c, id)
		return
	}

	var job models.VasJob
	if err := database.DB.First(&job, id).Error; err != nil {
		log.Printf("[VAS Jobs] failed to read started job %d: %v", id, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal memuat pekerjaan"})
		return
	}
	c.JSON(http.StatusOK, job)
}

func EndVasJob(c *gin.Context) {
	id, ok := parseVasJobID(c)
	if !ok {
		return
	}
	var req endVasJobRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Actual Quantity wajib diisi dan tidak boleh negatif"})
		return
	}

	var job models.VasJob
	if err := database.DB.First(&job, id).Error; err != nil {
		if err == gorm.ErrRecordNotFound {
			c.JSON(http.StatusNotFound, gin.H{"error": "VAS Job Card tidak ditemukan"})
			return
		}
		log.Printf("[VAS Jobs] failed to read job %d before ending: %v", id, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal memuat pekerjaan"})
		return
	}
	if job.Status != models.VasJobStatusInProgress || job.StartedAt == nil {
		c.JSON(http.StatusConflict, gin.H{"error": "Hanya pekerjaan IN PROGRESS yang dapat diakhiri"})
		return
	}

	completedAt := time.Now()
	durationSeconds := int64(completedAt.Sub(*job.StartedAt).Seconds())
	if durationSeconds < 0 {
		durationSeconds = 0
	}
	username, _ := c.Get("username")
	result := database.DB.Model(&models.VasJob{}).
		Where("id = ? AND status = ?", id, models.VasJobStatusInProgress).
		Updates(map[string]interface{}{
			"status":           models.VasJobStatusCompleted,
			"actual_quantity":  *req.ActualQuantity,
			"completed_at":     completedAt,
			"duration_seconds": durationSeconds,
			"updated_by":       fmt.Sprint(username),
		})
	if result.Error != nil {
		log.Printf("[VAS Jobs] failed to complete job %d: %v", id, result.Error)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal mengakhiri pekerjaan"})
		return
	}
	if result.RowsAffected == 0 {
		writeVasJobStateError(c, id)
		return
	}

	if err := database.DB.First(&job, id).Error; err != nil {
		log.Printf("[VAS Jobs] failed to read completed job %d: %v", id, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal memuat hasil pekerjaan"})
		return
	}
	c.JSON(http.StatusOK, job)
}

func parseVasJobID(c *gin.Context) (uint, bool) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil || id == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "ID VAS Job Card tidak valid"})
		return 0, false
	}
	return uint(id), true
}

func writeVasJobStateError(c *gin.Context, id uint) {
	var job models.VasJob
	err := database.DB.First(&job, id).Error
	if err == gorm.ErrRecordNotFound {
		c.JSON(http.StatusNotFound, gin.H{"error": "VAS Job Card tidak ditemukan"})
		return
	}
	if err != nil {
		log.Printf("[VAS Jobs] failed to check state for job %d: %v", id, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal memeriksa status pekerjaan"})
		return
	}
	c.JSON(http.StatusConflict, gin.H{"error": "Status pekerjaan sudah berubah"})
}
