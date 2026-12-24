package main

import (
	"log"
	"os"
	"strings"
	"time"

	"warehouse-report-monitoring/internal/database"
	"warehouse-report-monitoring/internal/handlers"
	"warehouse-report-monitoring/internal/middleware"
	minioClient "warehouse-report-monitoring/internal/minio"
	"warehouse-report-monitoring/internal/models"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
)

func main() {
	// Connect to database
	database.Connect()
	database.AutoMigrate()
	database.SeedDefaultUsers()
	minioClient.InitMinio()

	// Setup Gin
	if os.Getenv("GIN_MODE") == "release" {
		gin.SetMode(gin.ReleaseMode)
	}
	r := gin.Default()
	// Trust Nginx reverse proxy (Docker bridge network) so c.ClientIP() returns real client IP
	r.SetTrustedProxies([]string{"172.16.0.0/12", "10.0.0.0/8", "192.168.0.0/16"})
	r.MaxMultipartMemory = 50 << 20 // 50 MB

	// CORS — read allowed origins from env (comma-separated), default to common dev origins
	allowedOrigins := []string{"http://localhost:5173", "http://localhost:8080", "http://localhost:8070"}
	if envOrigins := os.Getenv("CORS_ORIGINS"); envOrigins != "" {
		allowedOrigins = strings.Split(envOrigins, ",")
		for i := range allowedOrigins {
			allowedOrigins[i] = strings.TrimSpace(allowedOrigins[i])
		}
	}
	log.Printf("[CORS] Allowed origins: %v", allowedOrigins)
	r.Use(cors.New(cors.Config{
		AllowOrigins:     allowedOrigins,
		AllowMethods:     []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowHeaders:     []string{"Origin", "Content-Type", "Accept", "Authorization"},
		ExposeHeaders:    []string{"Content-Length"},
		AllowCredentials: true,
	}))

	// Health check
	r.GET("/health", func(c *gin.Context) {
		c.JSON(200, gin.H{"status": "ok"})
	})

	// Public routes
	api := r.Group("/api")

	// Rate limiter for login: 5 attempts per minute per IP
	loginLimiter := middleware.NewLoginRateLimiter(5, 1*time.Minute)
	api.POST("/auth/login", loginLimiter.Middleware(), handlers.Login)

	// Public clock routes (no auth needed for clock in/out kiosk)
	// NOTE: IP restriction temporarily disabled — re-enable clockGuard when ready
	// clockGuard := middleware.IPWhitelist()
	clockEmployees := handlers.NewResource[models.Employee]("employees")
	clockAttendances := &handlers.ClockAttendanceHandler{}
	api.GET("/clock/employees", clockEmployees.List)
	api.GET("/clock/attendances", clockAttendances.List)
	api.POST("/clock/attendances", clockAttendances.ClockIn)
	api.PUT("/clock/attendances/:id", clockAttendances.ClockOut)

	// Public read-only routes for Key Account pages (no auth needed)
	publicSoh := handlers.NewResource[models.Soh]("soh")
	publicLocations := handlers.NewResource[models.Location]("locations")
	publicBeritaAcara := handlers.NewResource[models.BeritaAcara]("berita-acara")
	api.GET("/public/soh", publicSoh.List)
	api.GET("/public/locations", publicLocations.List)
	api.GET("/public/berita-acara", publicBeritaAcara.List)
	api.POST("/public/berita-acara", publicBeritaAcara.Create)

	// Protected routes
	protected := api.Group("")
	protected.Use(middleware.AuthRequired())
	protected.GET("/auth/me", handlers.GetCurrentUser)
	protected.POST("/tools/lpn-labels/generate", handlers.GenerateLpnLabels)
	protected.GET("/vas-jobs", handlers.ListVasJobs)
	protected.POST("/vas-jobs", handlers.CreateVasJob)
	protected.PUT("/vas-jobs/:id", handlers.UpdateVasJob)
	protected.POST("/vas-jobs/:id/start", handlers.StartVasJob)
	protected.POST("/vas-jobs/:id/end", handlers.EndVasJob)

	// User management routes
	protected.GET("/users", handlers.ListUsers)
	protected.POST("/users", handlers.CreateUser)
	protected.PUT("/users/:id/password", handlers.ChangePassword)
	protected.PUT("/users/:id/role", handlers.ChangeRole)
	protected.DELETE("/users/:id", handlers.DeleteUser)

	// Register all resource routes using generic handler
	arrivals := handlers.NewResource[models.Arrival]("arrivals")
	arrivals.RegisterRoutes(protected.Group("/arrivals"))

	transactions := handlers.NewResource[models.Transaction]("transactions")
	transactions.RegisterRoutes(protected.Group("/transactions"))

	vas := handlers.NewResource[models.Vas]("vas")
	vas.RegisterRoutes(protected.Group("/vas"))

	dcc := handlers.NewResource[models.Dcc]("dcc")
	dcc.RegisterRoutes(protected.Group("/dcc"))

	damages := handlers.NewResource[models.Damage]("damages")
	damages.RegisterRoutes(protected.Group("/damages"))

	soh := handlers.NewResource[models.Soh]("soh")
	soh.RegisterRoutes(protected.Group("/soh"))

	qcReturns := handlers.NewResource[models.QcReturn]("qc-returns")
	qcReturns.RegisterRoutes(protected.Group("/qc-returns"))

	locations := handlers.NewResource[models.Location]("locations")
	locations.RegisterRoutes(protected.Group("/locations"))

	attendances := handlers.NewResource[models.Attendance]("attendances")
	attendances.RegisterRoutes(protected.Group("/attendances"))

	employees := handlers.NewResource[models.Employee]("employees")
	employees.RegisterRoutes(protected.Group("/employees"))

	productivity := handlers.NewResource[models.ProjectProductivity]("project-productivities")
	productivity.RegisterRoutes(protected.Group("/project-productivities"))

	unloadings := handlers.NewResource[models.Unloading]("unloadings")
	unloadings.RegisterRoutes(protected.Group("/unloadings"))

	schedules := handlers.NewResource[models.Schedule]("schedules")
	schedules.RegisterRoutes(protected.Group("/schedules"))

	briefings := handlers.NewResource[models.Briefing]("briefings")
	briefings.RegisterRoutes(protected.Group("/briefings"))

	dailyInboundSchedules := handlers.NewResource[models.DailyInboundSchedule]("daily-inbound-schedules")
	dailyInboundSchedules.RegisterRoutes(protected.Group("/daily-inbound-schedules"))

	beritaAcara := handlers.NewResource[models.BeritaAcara]("berita-acara")
	beritaAcara.RegisterRoutes(protected.Group("/berita-acara"))

	stockOpnames := handlers.NewResource[models.StockOpname]("stock-opnames")
	stockOpnames.RegisterRoutes(protected.Group("/stock-opnames"))

	additionalMp := handlers.NewResource[models.AdditionalMp]("additional-mp")
	additionalMp.RegisterRoutes(protected.Group("/additional-mp"))

	masterItems := handlers.NewResource[models.MasterItem]("master-items")
	masterItems.RegisterRoutes(protected.Group("/master-items"))

	inboundRejections := handlers.NewResource[models.InboundRejection]("inbound-rejections")
	inboundRejections.RegisterRoutes(protected.Group("/inbound-rejections"))

	inboundCases := handlers.NewResource[models.InboundCase]("inbound-cases")
	inboundCases.RegisterRoutes(protected.Group("/inbound-cases"))

	returnTransactions := handlers.NewResource[models.ReturnTransaction]("return-transactions")
	returnTransactions.RegisterRoutes(protected.Group("/return-transactions"))

	returnReceives := handlers.NewResource[models.ReturnReceive]("return-receives")
	returnReceives.RegisterRoutes(protected.Group("/return-receives"))

	rejectReturns := handlers.NewResource[models.RejectReturn]("reject-returns")
	rejectReturns.RegisterRoutes(protected.Group("/reject-returns"))

	orderPerBrands := handlers.NewResource[models.OrderPerBrand]("order-per-brands")
	orderPerBrands.RegisterRoutes(protected.Group("/order-per-brands"))

	workflows := handlers.NewResource[models.Workflow]("workflows")
	workflows.RegisterRoutes(protected.Group("/workflows"))

	inventoryProjects := handlers.NewResource[models.InventoryProject]("inventory-projects")
	inventoryProjects.RegisterRoutes(protected.Group("/inventory-projects"))

	inventoryTransferOrders := handlers.NewResource[models.InventoryTransferOrder]("inventory-transfer-orders")
	inventoryTransferOrders.RegisterRoutes(protected.Group("/inventory-transfer-orders"))

	heatmapOverrides := handlers.NewResource[models.HeatmapOverride]("heatmap-overrides")
	heatmapOverrides.RegisterRoutes(protected.Group("/heatmap-overrides"))

	// Unboxing feature disabled per user request
	// unboxingHandler := handlers.NewUnboxingHandler()
	// unboxingHandler.RegisterRoutes(protected.Group("/unboxings"))

	// Serve React static files (production build in ./static)
	r.Static("/assets", "./static/assets")
	r.StaticFile("/favicon.svg", "./static/favicon.svg")
	r.StaticFile("/favicon.ico", "./static/favicon.ico")

	// SPA fallback: serve index.html for all non-API routes
	r.NoRoute(func(c *gin.Context) {
		c.File("./static/index.html")
	})

	// Start server
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	log.Printf("[Server] Starting on :%s", port)
	if err := r.Run(":" + port); err != nil {
		log.Fatalf("Failed to start server: %v", err)
	}
}
