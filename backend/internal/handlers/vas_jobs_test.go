package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"warehouse-report-monitoring/internal/database"
	"warehouse-report-monitoring/internal/models"

	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"gorm.io/gorm"
)

func TestVasJobLifecyclePersistsTimestampsQuantityAndDuration(t *testing.T) {
	testVasJobsDB(t)

	createResponse := callVasJobHandler(http.MethodPost, "/vas-jobs", `{
		"vas_type":"Barcode",
		"item_type":"Gimmick",
		"brand":"Example Brand",
		"sku_code":"SKU-001",
		"product_name":"Example Product",
		"original_barcode":"123456789",
		"new_barcode":"987654321",
		"target_quantity":100,
		"assigned_operator":"Operator One",
		"remarks":"Test job"
	}`, CreateVasJob)
	if createResponse.Code != http.StatusCreated {
		t.Fatalf("expected job creation, got %d: %s", createResponse.Code, createResponse.Body.String())
	}

	var job models.VasJob
	if err := json.Unmarshal(createResponse.Body.Bytes(), &job); err != nil {
		t.Fatalf("decode created job: %v", err)
	}
	if job.JobID == nil || *job.JobID != "VAS-000001" {
		t.Fatalf("expected generated VAS job ID, got %v", job.JobID)
	}
	if job.Status != models.VasJobStatusWaiting || job.ActualQuantity != 0 {
		t.Fatalf("unexpected initial job state: status=%q actual=%d", job.Status, job.ActualQuantity)
	}
	if job.ItemType != "Gimmick" {
		t.Fatalf("expected item type to persist as Gimmick, got %q", job.ItemType)
	}

	startResponse := callVasJobHandler(http.MethodPost, "/vas-jobs/1/start", "", StartVasJob)
	if startResponse.Code != http.StatusOK {
		t.Fatalf("expected job to start, got %d: %s", startResponse.Code, startResponse.Body.String())
	}
	if err := json.Unmarshal(startResponse.Body.Bytes(), &job); err != nil {
		t.Fatalf("decode started job: %v", err)
	}
	if job.Status != models.VasJobStatusInProgress || job.StartedAt == nil {
		t.Fatalf("start timestamp/status not persisted: %#v", job)
	}

	endResponse := callVasJobHandler(http.MethodPost, "/vas-jobs/1/end", `{"actual_quantity":87}`, EndVasJob)
	if endResponse.Code != http.StatusOK {
		t.Fatalf("expected job to complete, got %d: %s", endResponse.Code, endResponse.Body.String())
	}
	if err := json.Unmarshal(endResponse.Body.Bytes(), &job); err != nil {
		t.Fatalf("decode completed job: %v", err)
	}
	if job.Status != models.VasJobStatusCompleted ||
		job.CompletedAt == nil ||
		job.ActualQuantity != 87 ||
		job.DurationSeconds < 0 {
		t.Fatalf("completed job values were not persisted: %#v", job)
	}

	listResponse := callVasJobHandler(http.MethodGet, "/vas-jobs", "", ListVasJobs)
	if listResponse.Code != http.StatusOK {
		t.Fatalf("expected job history, got %d: %s", listResponse.Code, listResponse.Body.String())
	}
	var jobs []models.VasJob
	if err := json.Unmarshal(listResponse.Body.Bytes(), &jobs); err != nil {
		t.Fatalf("decode job history: %v", err)
	}
	if len(jobs) != 1 || jobs[0].Status != models.VasJobStatusCompleted || jobs[0].ActualQuantity != 87 {
		t.Fatalf("completed job missing from persistent history: %#v", jobs)
	}
}

func TestVasJobLifecycleRejectsInvalidTransitionsAndQuantities(t *testing.T) {
	testVasJobsDB(t)
	createResponse := callVasJobHandler(http.MethodPost, "/vas-jobs", `{
		"vas_type":"Sticker",
		"item_type":"Barang Jual",
		"brand":"Example Brand",
		"sku_code":"SKU-002",
		"target_quantity":10,
		"assigned_operator":"Operator Two"
	}`, CreateVasJob)
	if createResponse.Code != http.StatusCreated {
		t.Fatalf("expected job creation, got %d: %s", createResponse.Code, createResponse.Body.String())
	}

	endWaitingResponse := callVasJobHandler(http.MethodPost, "/vas-jobs/1/end", `{"actual_quantity":1}`, EndVasJob)
	if endWaitingResponse.Code != http.StatusConflict {
		t.Fatalf("expected waiting job end to conflict, got %d", endWaitingResponse.Code)
	}

	badQuantityResponse := callVasJobHandler(http.MethodPost, "/vas-jobs/1/end", `{"actual_quantity":-1}`, EndVasJob)
	if badQuantityResponse.Code != http.StatusBadRequest {
		t.Fatalf("expected negative quantity rejection, got %d", badQuantityResponse.Code)
	}
}

func TestVasJobRejectsInvalidItemType(t *testing.T) {
	testVasJobsDB(t)
	response := callVasJobHandler(http.MethodPost, "/vas-jobs", `{
		"vas_type":"Sticker",
		"item_type":"Gift",
		"brand":"Example Brand",
		"sku_code":"SKU-004",
		"target_quantity":10,
		"assigned_operator":"Operator Four"
	}`, CreateVasJob)
	if response.Code != http.StatusBadRequest {
		t.Fatalf("expected invalid item type rejection, got %d: %s", response.Code, response.Body.String())
	}
}

func TestVasJobUpdateRoleRestrictionsAndLifecycleFields(t *testing.T) {
	testVasJobsDB(t)
	createResponse := callVasJobHandler(http.MethodPost, "/vas-jobs", `{
		"vas_type":"Sticker",
		"item_type":"Barang Jual",
		"brand":"Example Brand",
		"sku_code":"SKU-005",
		"target_quantity":10,
		"assigned_operator":"Operator Five"
	}`, CreateVasJob)
	if createResponse.Code != http.StatusCreated {
		t.Fatalf("expected job creation, got %d: %s", createResponse.Code, createResponse.Body.String())
	}

	updateBody := `{
		"vas_type":"Bundling",
		"item_type":"Gimmick",
		"brand":"Updated Brand",
		"sku_code":"SKU-UPDATED",
		"target_quantity":20,
		"assigned_operator":"Operator Six",
		"remarks":"Updated note"
	}`
	waitingUpdate := callVasJobHandler(http.MethodPut, "/vas-jobs/1", updateBody, UpdateVasJob)
	if waitingUpdate.Code != http.StatusOK {
		t.Fatalf("expected non-supervisor to edit waiting job, got %d: %s", waitingUpdate.Code, waitingUpdate.Body.String())
	}

	startResponse := callVasJobHandler(http.MethodPost, "/vas-jobs/1/start", "", StartVasJob)
	if startResponse.Code != http.StatusOK {
		t.Fatalf("expected job to start, got %d: %s", startResponse.Code, startResponse.Body.String())
	}
	deniedUpdate := callVasJobHandler(http.MethodPut, "/vas-jobs/1", updateBody, UpdateVasJob)
	if deniedUpdate.Code != http.StatusForbidden {
		t.Fatalf("expected non-supervisor edit to be forbidden for in-progress job, got %d", deniedUpdate.Code)
	}

	supervisorUpdate := callVasJobHandlerAsRole(http.MethodPut, "/vas-jobs/1", updateBody, UpdateVasJob, "supervisor")
	if supervisorUpdate.Code != http.StatusOK {
		t.Fatalf("expected supervisor to edit in-progress job, got %d: %s", supervisorUpdate.Code, supervisorUpdate.Body.String())
	}
	var job models.VasJob
	if err := json.Unmarshal(supervisorUpdate.Body.Bytes(), &job); err != nil {
		t.Fatalf("decode updated job: %v", err)
	}
	if job.Status != models.VasJobStatusInProgress || job.StartedAt == nil ||
		job.ActualQuantity != 0 || job.TargetQuantity != 20 || job.AssignedOperator != "Operator Six" {
		t.Fatalf("job update changed lifecycle fields or missed job fields: %#v", job)
	}

	endResponse := callVasJobHandler(http.MethodPost, "/vas-jobs/1/end", `{"actual_quantity":8}`, EndVasJob)
	if endResponse.Code != http.StatusOK {
		t.Fatalf("expected job to complete, got %d: %s", endResponse.Code, endResponse.Body.String())
	}
	deniedCompletedUpdate := callVasJobHandler(http.MethodPut, "/vas-jobs/1", updateBody, UpdateVasJob)
	if deniedCompletedUpdate.Code != http.StatusForbidden {
		t.Fatalf("expected non-supervisor edit to be forbidden for completed job, got %d", deniedCompletedUpdate.Code)
	}
	completedUpdateBody := `{
		"vas_type":"Bundling",
		"item_type":"Gimmick",
		"brand":"Updated Brand",
		"sku_code":"SKU-UPDATED",
		"target_quantity":20,
		"assigned_operator":"Operator Six",
		"remarks":"Updated note",
		"started_at":"2026-12-24T05:30:00Z",
		"completed_at":"2026-12-24T06:45:15Z"
	}`
	invalidCompletedUpdateBody := strings.Replace(completedUpdateBody,
		`"started_at":"2026-12-24T05:30:00Z"`,
		`"started_at":"2026-12-24T06:45:15Z"`, 1)
	invalidCompletedUpdateBody = strings.Replace(invalidCompletedUpdateBody,
		`"completed_at":"2026-12-24T06:45:15Z"`,
		`"completed_at":"2026-12-24T05:30:00Z"`, 1)
	invalidCompletedUpdate := callVasJobHandlerAsRole(http.MethodPut, "/vas-jobs/1", invalidCompletedUpdateBody, UpdateVasJob, "supervisor")
	if invalidCompletedUpdate.Code != http.StatusBadRequest {
		t.Fatalf("expected end before start rejection, got %d", invalidCompletedUpdate.Code)
	}
	completedUpdate := callVasJobHandlerAsRole(http.MethodPut, "/vas-jobs/1", completedUpdateBody, UpdateVasJob, "supervisor")
	if completedUpdate.Code != http.StatusOK {
		t.Fatalf("expected supervisor to edit completed job, got %d: %s", completedUpdate.Code, completedUpdate.Body.String())
	}
	if err := json.Unmarshal(completedUpdate.Body.Bytes(), &job); err != nil {
		t.Fatalf("decode edited completed job: %v", err)
	}
	expectedStartedAt := time.Date(2026, 12, 24, 5, 30, 0, 0, time.UTC)
	expectedCompletedAt := time.Date(2026, 12, 24, 6, 45, 15, 0, time.UTC)
	if job.Status != models.VasJobStatusCompleted ||
		job.StartedAt == nil || !job.StartedAt.Equal(expectedStartedAt) ||
		job.CompletedAt == nil || !job.CompletedAt.Equal(expectedCompletedAt) ||
		job.DurationSeconds != 4515 || job.ActualQuantity != 8 {
		t.Fatalf("completed job update changed lifecycle fields: %#v", job)
	}
}

func testVasJobsDB(t *testing.T) {
	t.Helper()
	previousDB := database.DB
	testDB, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "vas-jobs.db")), &gorm.Config{})
	if err != nil {
		t.Fatalf("open VAS jobs test database: %v", err)
	}
	sqlDB, err := testDB.DB()
	if err != nil {
		t.Fatalf("get VAS jobs test connection: %v", err)
	}
	database.DB = testDB
	t.Cleanup(func() {
		database.DB = previousDB
		_ = sqlDB.Close()
	})
	if err := testDB.AutoMigrate(&models.VasJob{}); err != nil {
		t.Fatalf("migrate VAS jobs: %v", err)
	}
}

func callVasJobHandler(method, path, body string, handler gin.HandlerFunc) *httptest.ResponseRecorder {
	return callVasJobHandlerAsRole(method, path, body, handler, "admin_inbound")
}

func callVasJobHandlerAsRole(method, path, body string, handler gin.HandlerFunc, role string) *httptest.ResponseRecorder {
	gin.SetMode(gin.TestMode)
	request := httptest.NewRequest(method, path, strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(response)
	ctx.Request = request
	ctx.Params = gin.Params{{Key: "id", Value: "1"}}
	ctx.Set("username", "test-user")
	ctx.Set("role", role)
	handler(ctx)
	return response
}

func TestVasJobStartTimestampIsServerGenerated(t *testing.T) {
	testVasJobsDB(t)
	startedBefore := time.Now()
	createResponse := callVasJobHandler(http.MethodPost, "/vas-jobs", `{
		"vas_type":"Bundling",
		"item_type":"Barang Jual",
		"brand":"Example Brand",
		"sku_code":"SKU-003",
		"product_name":"Example Product",
		"original_barcode":"123456789",
		"target_quantity":5,
		"assigned_operator":"Operator Three"
	}`, CreateVasJob)
	if createResponse.Code != http.StatusCreated {
		t.Fatalf("expected job creation, got %d: %s", createResponse.Code, createResponse.Body.String())
	}
	response := callVasJobHandler(http.MethodPost, "/vas-jobs/1/start", "", StartVasJob)
	if response.Code != http.StatusOK {
		t.Fatalf("expected job start, got %d: %s", response.Code, response.Body.String())
	}
	var job models.VasJob
	if err := json.Unmarshal(response.Body.Bytes(), &job); err != nil {
		t.Fatalf("decode started job: %v", err)
	}
	if job.StartedAt == nil || job.StartedAt.Before(startedBefore.Add(-time.Second)) || job.StartedAt.After(time.Now().Add(time.Second)) {
		t.Fatalf("start timestamp should be set by server: %v", job.StartedAt)
	}
}
