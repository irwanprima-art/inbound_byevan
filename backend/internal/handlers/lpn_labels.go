package handlers

import (
	"fmt"
	"log"
	"net/http"

	"warehouse-report-monitoring/internal/database"
	"warehouse-report-monitoring/internal/models"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const maxLpnLabelBatchSize = 200

type generateLpnLabelsRequest struct {
	Type     string `json:"type" binding:"required"`
	Quantity int    `json:"quantity" binding:"required,min=1"`
}

type generateLpnLabelsResponse struct {
	Labels []models.LpnLabel `json:"labels"`
}

func GenerateLpnLabels(c *gin.Context) {
	var req generateLpnLabelsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Jenis dan jumlah label wajib diisi"})
		return
	}
	if req.Quantity > maxLpnLabelBatchSize {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Maksimal 200 label per batch"})
		return
	}

	prefixes := map[string]string{
		"inspect":  "IN",
		"putaway":  "PTW",
		"transfer": "TF",
	}
	prefix, ok := prefixes[req.Type]
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Jenis LPN tidak valid"})
		return
	}

	username, _ := c.Get("username")
	labels := make([]models.LpnLabel, 0, req.Quantity)
	err := database.DB.Transaction(func(tx *gorm.DB) error {
		for i := 0; i < req.Quantity; i++ {
			label := models.LpnLabel{
				Type:      req.Type,
				CreatedBy: fmt.Sprint(username),
			}
			if err := tx.Create(&label).Error; err != nil {
				return err
			}

			code := fmt.Sprintf("%s%09d", prefix, label.ID)
			if err := tx.Model(&label).Update("code", code).Error; err != nil {
				return err
			}
			label.Code = &code
			labels = append(labels, label)
		}
		return nil
	})
	if err != nil {
		log.Printf("[LPN] failed to reserve %d %s labels: %v", req.Quantity, req.Type, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Gagal membuat nomor LPN"})
		return
	}

	c.JSON(http.StatusCreated, generateLpnLabelsResponse{Labels: labels})
}
