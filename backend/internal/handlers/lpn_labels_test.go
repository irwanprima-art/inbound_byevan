package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"warehouse-report-monitoring/internal/database"
	"warehouse-report-monitoring/internal/models"

	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"gorm.io/gorm"
)

func TestGenerateLpnLabelsCreatesUniquePrefixedCodes(t *testing.T) {
	previousDB := database.DB
	testDB, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "lpn-labels.db")), &gorm.Config{})
	if err != nil {
		t.Fatalf("open test database: %v", err)
	}
	sqlDB, err := testDB.DB()
	if err != nil {
		t.Fatalf("get test database connection: %v", err)
	}
	database.DB = testDB
	t.Cleanup(func() {
		database.DB = previousDB
		_ = sqlDB.Close()
	})
	if err := testDB.AutoMigrate(&models.LpnLabel{}); err != nil {
		t.Fatalf("migrate LPN labels: %v", err)
	}

	first := callGenerateLpnLabels(`{"type":"inspect","quantity":2}`)
	if first.Code != http.StatusCreated {
		t.Fatalf("expected created response, got %d: %s", first.Code, first.Body.String())
	}
	var firstResponse generateLpnLabelsResponse
	if err := json.Unmarshal(first.Body.Bytes(), &firstResponse); err != nil {
		t.Fatalf("decode first response: %v", err)
	}
	if len(firstResponse.Labels) != 2 {
		t.Fatalf("expected 2 LPN labels, got %d", len(firstResponse.Labels))
	}
	if !strings.HasPrefix(*firstResponse.Labels[0].Code, "IN") ||
		!strings.HasPrefix(*firstResponse.Labels[1].Code, "IN") {
		t.Fatalf("inspect labels should start with IN: %#v", firstResponse.Labels)
	}
	if *firstResponse.Labels[0].Code == *firstResponse.Labels[1].Code {
		t.Fatal("generated codes in the same batch must be unique")
	}

	second := callGenerateLpnLabels(`{"type":"putaway","quantity":1}`)
	if second.Code != http.StatusCreated {
		t.Fatalf("expected created response, got %d: %s", second.Code, second.Body.String())
	}
	var secondResponse generateLpnLabelsResponse
	if err := json.Unmarshal(second.Body.Bytes(), &secondResponse); err != nil {
		t.Fatalf("decode second response: %v", err)
	}
	if len(secondResponse.Labels) != 1 || !strings.HasPrefix(*secondResponse.Labels[0].Code, "PTW") {
		t.Fatalf("putaway label should start with PTW: %#v", secondResponse.Labels)
	}
	for _, prior := range firstResponse.Labels {
		if *prior.Code == *secondResponse.Labels[0].Code {
			t.Fatalf("LPN code was reused: %s", *prior.Code)
		}
	}

	transfer := callGenerateLpnLabels(`{"type":"transfer","quantity":1}`)
	if transfer.Code != http.StatusCreated {
		t.Fatalf("expected created response, got %d: %s", transfer.Code, transfer.Body.String())
	}
	var transferResponse generateLpnLabelsResponse
	if err := json.Unmarshal(transfer.Body.Bytes(), &transferResponse); err != nil {
		t.Fatalf("decode transfer response: %v", err)
	}
	if len(transferResponse.Labels) != 1 || !strings.HasPrefix(*transferResponse.Labels[0].Code, "TF") {
		t.Fatalf("transfer label should start with TF: %#v", transferResponse.Labels)
	}

	var reservedCount int64
	if err := testDB.Model(&models.LpnLabel{}).Count(&reservedCount).Error; err != nil {
		t.Fatalf("count reserved labels: %v", err)
	}
	if reservedCount != 4 {
		t.Fatalf("expected all 4 generated LPNs to be reserved, found %d", reservedCount)
	}
}

func TestGenerateLpnLabelsRejectsInvalidRequests(t *testing.T) {
	for _, body := range []string{
		`{"type":"other","quantity":1}`,
		`{"type":"transfer","quantity":0}`,
		`{"type":"transfer","quantity":201}`,
	} {
		response := callGenerateLpnLabels(body)
		if response.Code != http.StatusBadRequest {
			t.Errorf("expected bad request for %s, got %d: %s", body, response.Code, response.Body.String())
		}
	}
}

func callGenerateLpnLabels(body string) *httptest.ResponseRecorder {
	gin.SetMode(gin.TestMode)
	request := httptest.NewRequest(http.MethodPost, "/tools/lpn-labels/generate", strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(response)
	ctx.Request = request
	ctx.Set("username", "test-user")
	GenerateLpnLabels(ctx)
	return response
}
