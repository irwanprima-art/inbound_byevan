package models

import (
	"time"

	"gorm.io/gorm"
)

// NOTE: Date fields use FlexDate type (defined in flexdate.go)
// which accepts multiple input formats and normalizes to YYYY-MM-DD

// Arrival represents inbound arrival data
type Arrival struct {
	ID                   uint           `gorm:"primaryKey" json:"id"`
	Date                 FlexDate       `gorm:"column:date;type:text;index" json:"date" binding:"required"`
	ScheduledArrivalTime FlexDate       `gorm:"column:scheduled_arrival_time;type:text;index" json:"scheduled_arrival_time"`
	ArrivalTime          FlexDate       `gorm:"column:arrival_time;type:text;index" json:"arrival_time"`
	FinishUnloadingTime  FlexDate       `gorm:"column:finish_unloading_time;type:text;index" json:"finish_unloading_time"`
	ReceiptNo            string         `gorm:"column:receipt_no" json:"receipt_no"`
	PoNo                 string         `gorm:"column:po_no" json:"po_no"`
	Supplier             string         `gorm:"column:supplier" json:"supplier"`
	Brand                string         `gorm:"column:brand" json:"brand" binding:"required"`
	PlanQty              int            `gorm:"column:plan_qty" json:"plan_qty" binding:"min=0"`
	PoQty                int            `gorm:"column:po_qty" json:"po_qty" binding:"min=0"`
	Operator             string         `gorm:"column:operator" json:"operator"`
	Note                 string         `gorm:"column:note" json:"note"`
	ItemType             string         `gorm:"column:item_type;default:Barang Jual" json:"item_type"`
	KingdeeStatus        string         `gorm:"column:kingdee_status" json:"kingdee_status"`
	DatePublishDO        FlexDate       `gorm:"column:date_publish_do;type:text;index" json:"date_publish_do"`
	RemarksPublishDO     string         `gorm:"column:remarks_publish_do" json:"remarks_publish_do"`
	Urgensi              string         `gorm:"column:urgensi" json:"urgensi"`
	UpdatedBy            string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt            time.Time      `json:"created_at"`
	UpdatedAt            time.Time      `json:"updated_at"`
	DeletedAt            gorm.DeletedAt `gorm:"index" json:"-"`
}

// Transaction represents inbound transaction data
type Transaction struct {
	ID              uint           `gorm:"primaryKey" json:"id"`
	Date            FlexDate       `gorm:"column:date;type:text;index" json:"date" binding:"required"`
	TimeTransaction FlexDate       `gorm:"column:time_transaction;type:text;index" json:"time_transaction"`
	ReceiptNo       string         `gorm:"column:receipt_no" json:"receipt_no"`
	Sku             string         `gorm:"column:sku" json:"sku" binding:"required"`
	OperateType     string         `gorm:"column:operate_type" json:"operate_type"`
	Qty             int            `gorm:"column:qty" json:"qty" binding:"min=0"`
	Operator        string         `gorm:"column:operator" json:"operator"`
	UpdatedBy       string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt       time.Time      `json:"created_at"`
	UpdatedAt       time.Time      `json:"updated_at"`
	DeletedAt       gorm.DeletedAt `gorm:"index" json:"-"`
}

// ReturnTransaction represents return transaction data (same structure as Transaction)
type ReturnTransaction struct {
	ID              uint           `gorm:"primaryKey" json:"id"`
	Date            FlexDate       `gorm:"column:date;type:text;index" json:"date" binding:"required"`
	TimeTransaction FlexDate       `gorm:"column:time_transaction;type:text;index" json:"time_transaction"`
	ReceiptNo       string         `gorm:"column:receipt_no" json:"receipt_no"`
	Sku             string         `gorm:"column:sku" json:"sku" binding:"required"`
	OperateType     string         `gorm:"column:operate_type" json:"operate_type"`
	Qty             int            `gorm:"column:qty" json:"qty" binding:"min=0"`
	Operator        string         `gorm:"column:operator" json:"operator"`
	UpdatedBy       string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt       time.Time      `json:"created_at"`
	UpdatedAt       time.Time      `json:"updated_at"`
	DeletedAt       gorm.DeletedAt `gorm:"index" json:"-"`
}

// ReturnReceive represents return receive data
type ReturnReceive struct {
	ID           uint           `gorm:"primaryKey" json:"id"`
	ReturnDate   FlexDate       `gorm:"column:return_date;type:text;index" json:"return_date"`
	ReceiveDate  FlexDate       `gorm:"column:receive_date;type:text;index" json:"receive_date"`
	Brand        string         `gorm:"column:brand" json:"brand"`
	ReceiptNo    string         `gorm:"column:receipt_no" json:"receipt_no"`
	RefNo        string         `gorm:"column:ref_no" json:"ref_no"`
	Owner        string         `gorm:"column:owner" json:"owner"`
	ArrivalDate  FlexDate       `gorm:"column:arrival_date;type:text;index" json:"arrival_date"`
	TrackingNo   string         `gorm:"column:tracking_no" json:"tracking_no"`
	Sku          string         `gorm:"column:sku" json:"sku"`
	StockStatus  string         `gorm:"column:stock_status" json:"stock_status"`
	ReturnQty    int            `gorm:"column:return_qty" json:"return_qty"`
	Operator     string         `gorm:"column:operator" json:"operator"`
	ReturnReason string         `gorm:"column:return_reason" json:"return_reason"`
	ReasonGroup  string         `gorm:"column:reason_group" json:"reason_group"`
	UpdatedBy    string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt    time.Time      `json:"created_at"`
	UpdatedAt    time.Time      `json:"updated_at"`
	DeletedAt    gorm.DeletedAt `gorm:"index" json:"-"`
}

// RejectReturn represents reject return data
type RejectReturn struct {
	ID        uint           `gorm:"primaryKey" json:"id"`
	InputDate FlexDate       `gorm:"column:input_date;type:text;index" json:"input_date"`
	OrderDate FlexDate       `gorm:"column:order_date;type:text;index" json:"order_date"`
	Brand     string         `gorm:"column:brand" json:"brand"`
	Platform  string         `gorm:"column:platform" json:"platform"`
	OrderID   string         `gorm:"column:order_id" json:"order_id"`
	Logistic  string         `gorm:"column:logistic" json:"logistic"`
	AwbNum    string         `gorm:"column:awb_num" json:"awb_num"`
	WhNote    string         `gorm:"column:wh_note" json:"wh_note"`
	CsName    string         `gorm:"column:cs_name" json:"cs_name"`
	Status    string         `gorm:"column:status" json:"status"`
	UpdatedBy string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt time.Time      `json:"created_at"`
	UpdatedAt time.Time      `json:"updated_at"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

// OrderPerBrand represents order per brand data (return order)
type OrderPerBrand struct {
	ID         uint           `gorm:"primaryKey" json:"id"`
	Month      string         `gorm:"column:month;index" json:"month"`
	Brand      string         `gorm:"column:brand" json:"brand"`
	OrderCount int            `gorm:"column:order_count" json:"order_count"`
	Qty        int            `gorm:"column:qty" json:"qty"`
	UpdatedBy  string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt  time.Time      `json:"created_at"`
	UpdatedAt  time.Time      `json:"updated_at"`
	DeletedAt  gorm.DeletedAt `gorm:"index" json:"-"`
}

// Vas represents VAS (Value Added Service) data
type Vas struct {
	ID        uint           `gorm:"primaryKey" json:"id"`
	Date      FlexDate       `gorm:"column:date;type:text;index" json:"date" binding:"required"`
	StartTime FlexDate       `gorm:"column:start_time;type:text;index" json:"start_time"`
	EndTime   FlexDate       `gorm:"column:end_time;type:text;index" json:"end_time"`
	Brand     string         `gorm:"column:brand" json:"brand" binding:"required"`
	Sku       string         `gorm:"column:sku" json:"sku" binding:"required"`
	VasType   string         `gorm:"column:vas_type" json:"vas_type" binding:"required"`
	Qty       int            `gorm:"column:qty" json:"qty" binding:"min=0"`
	Operator  string         `gorm:"column:operator" json:"operator"`
	ItemType  string         `gorm:"column:item_type;default:Barang Jual" json:"item_type"`
	Status    string         `gorm:"column:status;default:completed" json:"status"`
	UpdatedBy string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt time.Time      `json:"created_at"`
	UpdatedAt time.Time      `json:"updated_at"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

const (
	VasJobStatusWaiting    = "WAITING"
	VasJobStatusInProgress = "IN PROGRESS"
	VasJobStatusCompleted  = "COMPLETED"
)

// VasJob stores a persistent VAS work card and its lifecycle timestamps.
type VasJob struct {
	ID               uint       `gorm:"primaryKey" json:"id"`
	JobID            *string    `gorm:"uniqueIndex" json:"job_id"`
	VasType          string     `gorm:"not null" json:"vas_type"`
	ItemType         string     `gorm:"not null;default:''" json:"item_type"`
	Brand            string     `gorm:"index;not null" json:"brand"`
	SkuCode          string     `gorm:"column:sku_code;index;not null" json:"sku_code"`
	ProductName      string     `gorm:"not null" json:"product_name"`
	OriginalBarcode  string     `gorm:"not null" json:"original_barcode"`
	NewBarcode       string     `json:"new_barcode"`
	TargetQuantity   int        `gorm:"not null" json:"target_quantity"`
	ActualQuantity   int        `gorm:"not null;default:0" json:"actual_quantity"`
	AssignedOperator string     `gorm:"index;not null" json:"assigned_operator"`
	Remarks          string     `gorm:"type:text" json:"remarks"`
	Status           string     `gorm:"index;not null;default:WAITING" json:"status"`
	StartedAt        *time.Time `json:"started_at"`
	CompletedAt      *time.Time `json:"completed_at"`
	DurationSeconds  int64      `gorm:"not null;default:0" json:"duration_seconds"`
	CreatedBy        string     `json:"created_by"`
	UpdatedBy        string     `json:"updated_by"`
	CreatedAt        time.Time  `json:"created_at"`
	UpdatedAt        time.Time  `json:"updated_at"`
}

// Dcc represents Daily Cycle Count data
type Dcc struct {
	ID                uint           `gorm:"primaryKey" json:"id"`
	Date              FlexDate       `gorm:"column:date;type:text;index" json:"date" binding:"required"`
	PhyInv            string         `gorm:"column:phy_inv" json:"phy_inv"`
	Zone              string         `gorm:"column:zone" json:"zone"`
	Location          string         `gorm:"column:location" json:"location" binding:"required"`
	Owner             string         `gorm:"column:owner" json:"owner"`
	Sku               string         `gorm:"column:sku" json:"sku" binding:"required"`
	Brand             string         `gorm:"column:brand" json:"brand"`
	Description       string         `gorm:"column:description" json:"description"`
	SysQty            int            `gorm:"column:sys_qty" json:"sys_qty"`
	PhyQty            int            `gorm:"column:phy_qty" json:"phy_qty"`
	Variance          int            `gorm:"column:variance" json:"variance"`
	Operator          string         `gorm:"column:operator" json:"operator"`
	ReconcileSysQty   *int           `gorm:"column:reconcile_sys_qty" json:"reconcile_sys_qty"`
	ReconcilePhyQty   *int           `gorm:"column:reconcile_phy_qty" json:"reconcile_phy_qty"`
	ReconcileVariance *int           `gorm:"column:reconcile_variance" json:"reconcile_variance"`
	UpdatedBy         string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt         time.Time      `json:"created_at"`
	UpdatedAt         time.Time      `json:"updated_at"`
	DeletedAt         gorm.DeletedAt `gorm:"index" json:"-"`
}

// Damage represents project damage data
type Damage struct {
	ID           uint           `gorm:"primaryKey" json:"id"`
	Date         FlexDate       `gorm:"column:date;type:text;index" json:"date" binding:"required"`
	Brand        string         `gorm:"column:brand" json:"brand"`
	Sku          string         `gorm:"column:sku" json:"sku" binding:"required"`
	Description  string         `gorm:"column:description" json:"description"`
	Qty          int            `gorm:"column:qty" json:"qty" binding:"min=0"`
	DamageNote   string         `gorm:"column:damage_note" json:"damage_note"`
	DamageReason string         `gorm:"column:damage_reason" json:"damage_reason"`
	Operator     string         `gorm:"column:operator" json:"operator"`
	Owner        string         `gorm:"column:owner" json:"owner"`
	QcBy         string         `gorm:"column:qc_by" json:"qc_by"`
	UpdatedBy    string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt    time.Time      `json:"created_at"`
	UpdatedAt    time.Time      `json:"updated_at"`
	DeletedAt    gorm.DeletedAt `gorm:"index" json:"-"`
}

// Soh represents Stock on Hand data
type Soh struct {
	ID               uint           `gorm:"primaryKey" json:"id"`
	Location         string         `gorm:"column:location" json:"location" binding:"required"`
	LocationCategory string         `gorm:"column:location_category" json:"location_category"`
	Sku              string         `gorm:"column:sku" json:"sku" binding:"required"`
	SkuCategory      string         `gorm:"column:sku_category" json:"sku_category"`
	Brand            string         `gorm:"column:brand" json:"brand"`
	Zone             string         `gorm:"column:zone" json:"zone"`
	LocationType     string         `gorm:"column:location_type" json:"location_type"`
	Owner            string         `gorm:"column:owner" json:"owner"`
	Status           string         `gorm:"column:status" json:"status"`
	Qty              int            `gorm:"column:qty" json:"qty"`
	WhArrivalDate    FlexDate       `gorm:"column:wh_arrival_date;type:text;index" json:"wh_arrival_date"`
	ReceiptNo        string         `gorm:"column:receipt_no" json:"receipt_no"`
	MfgDate          FlexDate       `gorm:"column:mfg_date;type:text;index" json:"mfg_date"`
	ExpDate          FlexDate       `gorm:"column:exp_date;type:text;index" json:"exp_date"`
	BatchNo          string         `gorm:"column:batch_no" json:"batch_no"`
	DamageType       string         `gorm:"column:damage_type" json:"damage_type"`
	UpdateDate       FlexDate       `gorm:"column:update_date;type:text;index" json:"update_date"`
	UpdatedBy        string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt        time.Time      `json:"created_at"`
	UpdatedAt        time.Time      `json:"updated_at"`
	DeletedAt        gorm.DeletedAt `gorm:"index" json:"-"`
}

// QcReturn represents QC return data
type QcReturn struct {
	ID          uint           `gorm:"primaryKey" json:"id"`
	QcDate      FlexDate       `gorm:"column:qc_date;type:text;index" json:"qc_date" binding:"required"`
	Receipt     string         `gorm:"column:receipt" json:"receipt"`
	ReturnDate  FlexDate       `gorm:"column:return_date;type:text;index" json:"return_date"`
	Owner       string         `gorm:"column:owner" json:"owner"`
	Brand       string         `gorm:"column:brand" json:"brand"`
	Sku         string         `gorm:"column:sku" json:"sku" binding:"required"`
	Description string         `gorm:"column:description" json:"description"`
	Qty         int            `gorm:"column:qty" json:"qty" binding:"min=0"`
	FromLoc     string         `gorm:"column:from_loc" json:"from_loc"`
	ToLoc       string         `gorm:"column:to_loc" json:"to_loc"`
	Status      string         `gorm:"column:status" json:"status"`
	Operator    string         `gorm:"column:operator" json:"operator"`
	UpdatedBy   string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt   time.Time      `json:"created_at"`
	UpdatedAt   time.Time      `json:"updated_at"`
	DeletedAt   gorm.DeletedAt `gorm:"index" json:"-"`
}

// Location represents master location data
type Location struct {
	ID               uint           `gorm:"primaryKey" json:"id"`
	Location         string         `gorm:"column:location;uniqueIndex" json:"location" binding:"required"`
	LocationCategory string         `gorm:"column:location_category" json:"location_category"`
	Zone             string         `gorm:"column:zone" json:"zone"`
	LocationType     string         `gorm:"column:location_type" json:"location_type"`
	LocationGroup    string         `gorm:"column:location_group" json:"location_group"`
	DamageType       string         `gorm:"column:damage_type" json:"damage_type"`
	UpdatedBy        string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt        time.Time      `json:"created_at"`
	UpdatedAt        time.Time      `json:"updated_at"`
	DeletedAt        gorm.DeletedAt `gorm:"index" json:"-"`
}

// MasterItem represents master item / SKU data
type MasterItem struct {
	ID          uint           `gorm:"primaryKey" json:"id"`
	Sku         string         `gorm:"column:sku" json:"sku" binding:"required"`
	Description string         `gorm:"column:description" json:"description"`
	Brand       string         `gorm:"column:brand" json:"brand"`
	SkuCategory string         `gorm:"column:sku_category" json:"sku_category"`
	ItemClass   string         `gorm:"column:item_class" json:"item_class"`
	Owner       string         `gorm:"column:owner" json:"owner"`
	UpdatedBy   string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt   time.Time      `json:"created_at"`
	UpdatedAt   time.Time      `json:"updated_at"`
	DeletedAt   gorm.DeletedAt `gorm:"index" json:"-"`
}

// Attendance represents manpower attendance data.
// Company (GTI / JC / ACI) is not set during clock in/out — it is filled in
// manually by a Leader/Supervisor from the Manpower → Attendance page.
type Attendance struct {
	ID             uint           `gorm:"primaryKey" json:"id"`
	Date           FlexDate       `gorm:"column:date;type:text;index" json:"date" binding:"required"`
	Nik            string         `gorm:"column:nik" json:"nik" binding:"required"`
	Name           string         `gorm:"column:name" json:"name" binding:"required"`
	Jobdesc        string         `gorm:"column:jobdesc" json:"jobdesc"`
	ClockIn        string         `gorm:"column:clock_in" json:"clock_in"`
	ClockOut       string         `gorm:"column:clock_out" json:"clock_out"`
	Status         string         `gorm:"column:status" json:"status"`
	Company        string         `gorm:"column:company;default:''" json:"company"`
	Brand          string         `gorm:"column:brand;default:''" json:"brand"`
	Note           string         `gorm:"column:note;type:text" json:"note"`
	StatusEmployee string         `gorm:"column:status_employee;default:''" json:"status_employee"`
	ApprovalStatus string         `gorm:"column:approval_status;default:''" json:"approval_status"`
	ApprovalNote   string         `gorm:"column:approval_note" json:"approval_note"`
	UpdatedBy      string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt      time.Time      `json:"created_at"`
	UpdatedAt      time.Time      `json:"updated_at"`
	DeletedAt      gorm.DeletedAt `gorm:"index" json:"-"`
}

// Employee represents employee data
type Employee struct {
	ID        uint           `gorm:"primaryKey" json:"id"`
	Nik       string         `gorm:"column:nik" json:"nik" binding:"required"`
	Name      string         `gorm:"column:name" json:"name" binding:"required"`
	Status    string         `gorm:"column:status" json:"status"`
	IsActive  string         `gorm:"column:is_active;default:Active" json:"is_active"`
	UpdatedBy string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt time.Time      `json:"created_at"`
	UpdatedAt time.Time      `json:"updated_at"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

// ProjectProductivity represents project productivity data
type ProjectProductivity struct {
	ID        uint           `gorm:"primaryKey" json:"id"`
	Date      FlexDate       `gorm:"column:date;type:text;index" json:"date" binding:"required"`
	Project   string         `gorm:"column:project" json:"project" binding:"required"`
	Activity  string         `gorm:"column:activity" json:"activity"`
	Operator  string         `gorm:"column:operator" json:"operator"`
	Qty       int            `gorm:"column:qty" json:"qty" binding:"min=0"`
	Duration  string         `gorm:"column:duration" json:"duration"`
	Status    string         `gorm:"column:status" json:"status"`
	UpdatedBy string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt time.Time      `json:"created_at"`
	UpdatedAt time.Time      `json:"updated_at"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

// Unloading represents inbound unloading data
type Unloading struct {
	ID            uint           `gorm:"primaryKey" json:"id"`
	Date          FlexDate       `gorm:"column:date;type:text;index" json:"date" binding:"required"`
	Brand         string         `gorm:"column:brand" json:"brand" binding:"required"`
	VehicleType   string         `gorm:"column:vehicle_type" json:"vehicle_type"`
	TotalVehicles int            `gorm:"column:total_vehicles" json:"total_vehicles" binding:"min=0"`
	UpdatedBy     string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt     time.Time      `json:"created_at"`
	UpdatedAt     time.Time      `json:"updated_at"`
	DeletedAt     gorm.DeletedAt `gorm:"index" json:"-"`
}

// User represents auth user for JWT login
type User struct {
	ID       uint   `gorm:"primaryKey" json:"id"`
	Username string `gorm:"uniqueIndex;not null" json:"username"`
	Password string `gorm:"not null" json:"-"`
	Role     string `gorm:"not null" json:"role"`
}

// Schedule represents manpower weekly schedule
type Schedule struct {
	ID        uint           `gorm:"primaryKey" json:"id"`
	Date      FlexDate       `gorm:"column:date;type:text;index" json:"date" binding:"required"`
	Nik       string         `gorm:"column:nik" json:"nik" binding:"required"`
	Name      string         `gorm:"column:name" json:"name"`
	Jobdesc   string         `gorm:"column:jobdesc" json:"jobdesc"`
	ClockIn   string         `gorm:"column:clock_in" json:"clock_in"`
	ClockOut  string         `gorm:"column:clock_out" json:"clock_out"`
	UpdatedBy string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt time.Time      `json:"created_at"`
	UpdatedAt time.Time      `json:"updated_at"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

// BeritaAcara represents official warehouse report documents
type BeritaAcara struct {
	ID        uint           `gorm:"primaryKey" json:"id"`
	DocType   string         `gorm:"column:doc_type" json:"doc_type" binding:"required"`
	DocNumber string         `gorm:"column:doc_number;index" json:"doc_number"`
	Date      FlexDate       `gorm:"column:date;type:text;index" json:"date" binding:"required"`
	Checker   string         `gorm:"column:checker" json:"checker"`
	Kepada    string         `gorm:"column:kepada" json:"kepada"`
	Dari      string         `gorm:"column:dari" json:"dari"`
	Items     string         `gorm:"column:items;type:text" json:"items"`
	Notes     string         `gorm:"column:notes;type:text" json:"notes"`
	Warehouse string         `gorm:"column:warehouse;default:WH-JC" json:"warehouse"`
	PicName   string         `gorm:"column:pic_name" json:"pic_name"`
	UpdatedBy string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt time.Time      `json:"created_at"`
	UpdatedAt time.Time      `json:"updated_at"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

// StockOpname represents stock opname records (same structure as Dcc)
type StockOpname struct {
	ID          uint           `gorm:"primaryKey" json:"id"`
	Date        FlexDate       `gorm:"column:date;type:text;index" json:"date" binding:"required"`
	PhyInv      string         `gorm:"column:phy_inv" json:"phy_inv"`
	Zone        string         `gorm:"column:zone" json:"zone"`
	Location    string         `gorm:"column:location" json:"location" binding:"required"`
	Owner       string         `gorm:"column:owner" json:"owner"`
	Sku         string         `gorm:"column:sku" json:"sku" binding:"required"`
	Brand       string         `gorm:"column:brand" json:"brand"`
	Description string         `gorm:"column:description" json:"description"`
	SysQty      int            `gorm:"column:sys_qty" json:"sys_qty"`
	PhyQty      int            `gorm:"column:phy_qty" json:"phy_qty"`
	Variance    int            `gorm:"column:variance" json:"variance"`
	Operator    string         `gorm:"column:operator" json:"operator"`
	UpdatedBy   string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt   time.Time      `json:"created_at"`
	UpdatedAt   time.Time      `json:"updated_at"`
	DeletedAt   gorm.DeletedAt `gorm:"index" json:"-"`
}

// AdditionalMp represents additional manpower entries per date
type AdditionalMp struct {
	ID           uint           `gorm:"primaryKey" json:"id"`
	Date         FlexDate       `gorm:"column:date;type:text;index" json:"date" binding:"required"`
	AdditionalMp int            `gorm:"column:additional_mp" json:"additional_mp"`
	Tasks        string         `gorm:"column:tasks;type:text" json:"tasks"`
	UpdatedBy    string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt    time.Time      `json:"created_at"`
	UpdatedAt    time.Time      `json:"updated_at"`
	DeletedAt    gorm.DeletedAt `gorm:"index" json:"-"`
}

// Briefing represents a manpower briefing note for a specific date.
type Briefing struct {
	ID              uint           `gorm:"primaryKey" json:"id"`
	Date            FlexDate       `gorm:"column:date;type:text;index" json:"date" binding:"required"`
	Shift           string         `gorm:"column:shift;default:Shift 1" json:"shift"`
	Pic             string         `gorm:"column:pic" json:"pic"`
	Notes           string         `gorm:"column:notes;type:text" json:"notes"`
	ScheduleInbound string         `gorm:"column:schedule_inbound;type:text" json:"schedule_inbound"`
	UpdatedBy       string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt       time.Time      `json:"created_at"`
	UpdatedAt       time.Time      `json:"updated_at"`
	DeletedAt       gorm.DeletedAt `gorm:"index" json:"-"`
}

// DailyInboundSchedule stores the manually entered inbound schedule independently of briefing shifts.
type DailyInboundSchedule struct {
	ID        uint           `gorm:"primaryKey" json:"id"`
	Date      FlexDate       `gorm:"column:date;type:text;uniqueIndex:idx_daily_inbound_schedules_date" json:"date" binding:"required"`
	Entries   string         `gorm:"column:entries;type:text" json:"entries"`
	CreatedAt time.Time      `json:"created_at"`
	UpdatedAt time.Time      `json:"updated_at"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

// InboundRejection represents tolakan (rejected goods) in inbound
type InboundRejection struct {
	ID           uint           `gorm:"primaryKey" json:"id"`
	Date         FlexDate       `gorm:"column:date;type:text;index" json:"date" binding:"required"`
	Brand        string         `gorm:"column:brand" json:"brand"`
	Sku          string         `gorm:"column:sku" json:"sku"`
	SerialNumber string         `gorm:"column:serial_number" json:"serial_number"`
	Catatan      string         `gorm:"column:catatan" json:"catatan"`
	Qty          int            `gorm:"column:qty" json:"qty" binding:"min=0"`
	SourceDocNo  string         `gorm:"column:source_doc_no" json:"source_doc_no"` // BA doc_number ref
	UpdatedBy    string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt    time.Time      `json:"created_at"`
	UpdatedAt    time.Time      `json:"updated_at"`
	DeletedAt    gorm.DeletedAt `gorm:"index" json:"-"`
}

// InboundCase represents inbound case tracking data
type InboundCase struct {
	ID         uint           `gorm:"primaryKey" json:"id"`
	Date       FlexDate       `gorm:"column:date;type:text;index" json:"date" binding:"required"`
	ReceiptNo  string         `gorm:"column:receipt_no" json:"receipt_no"`
	Sku        string         `gorm:"column:sku" json:"sku"`
	Brand      string         `gorm:"column:brand" json:"brand"`
	Case       string         `gorm:"column:case" json:"case"`
	Operator   string         `gorm:"column:operator" json:"operator"`
	Qty        int            `gorm:"column:qty" json:"qty" binding:"min=0"`
	Keterangan string         `gorm:"column:keterangan" json:"keterangan"`
	CreatedAt  time.Time      `json:"created_at"`
	UpdatedAt  time.Time      `json:"updated_at"`
	DeletedAt  gorm.DeletedAt `gorm:"index" json:"-"`
}

// Workflow represents a warehouse process workflow/flowchart
type Workflow struct {
	ID        uint           `gorm:"primaryKey" json:"id"`
	Name      string         `gorm:"column:name" json:"name" binding:"required"`
	Steps     string         `gorm:"column:steps;type:text" json:"steps"`
	UpdatedBy string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt time.Time      `json:"created_at"`
	UpdatedAt time.Time      `json:"updated_at"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

// InventoryProject represents inventory project tracking
type InventoryProject struct {
	ID          uint           `gorm:"primaryKey" json:"id"`
	StartDate   FlexDate       `gorm:"column:start_date;type:text;index" json:"start_date" binding:"required"`
	ProjectName string         `gorm:"column:project_name" json:"project_name" binding:"required"`
	Task        string         `gorm:"column:task" json:"task"`
	TargetDate  FlexDate       `gorm:"column:target_date;type:text;index" json:"target_date"`
	Status      string         `gorm:"column:status;default:Open" json:"status"`
	UpdatedBy   string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt   time.Time      `json:"created_at"`
	UpdatedAt   time.Time      `json:"updated_at"`
	DeletedAt   gorm.DeletedAt `gorm:"index" json:"-"`
}

// InventoryTransferOrder tracks quantities transferred between warehouses.
type InventoryTransferOrder struct {
	ID              uint           `gorm:"primaryKey" json:"id"`
	DateOut         FlexDate       `gorm:"column:date_out;type:text;index" json:"date_out"`
	TransferOrderNo string         `gorm:"column:transfer_order_no;index" json:"transfer_order_no"`
	Sku             string         `gorm:"column:sku;index" json:"sku"`
	Description     string         `gorm:"column:description" json:"description"`
	OutQty          int            `gorm:"column:out_qty" json:"out_qty"`
	WhFrom          string         `gorm:"column:wh_from" json:"wh_from"`
	QtyIn           int            `gorm:"column:qty_in" json:"qty_in"`
	WhTo            string         `gorm:"column:wh_to" json:"wh_to"`
	DateIn          FlexDate       `gorm:"column:date_in;type:text;index" json:"date_in"`
	UpdatedBy       string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt       time.Time      `json:"created_at"`
	UpdatedAt       time.Time      `json:"updated_at"`
	DeletedAt       gorm.DeletedAt `gorm:"index" json:"-"`
}

// LpnLabel reserves a generated LPN code so it cannot be issued again.
type LpnLabel struct {
	ID        uint      `gorm:"primaryKey" json:"id"`
	Code      *string   `gorm:"uniqueIndex" json:"lpn"`
	Type      string    `gorm:"index;not null" json:"type"`
	CreatedBy string    `json:"created_by"`
	CreatedAt time.Time `json:"created_at"`
}

// HeatmapOverride represents a manual location override in the storage heatmap
type HeatmapOverride struct {
	ID        uint           `gorm:"primaryKey" json:"id"`
	Location  string         `gorm:"column:location;uniqueIndex" json:"location" binding:"required"`
	Note      string         `gorm:"column:note" json:"note"`
	UpdatedBy string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt time.Time      `json:"created_at"`
	UpdatedAt time.Time      `json:"updated_at"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

// ReturnUnboxing represents a return order unboxing session with video recording
type ReturnUnboxing struct {
	ID         uint           `gorm:"primaryKey" json:"id"`
	Date       FlexDate       `gorm:"column:date;type:text;index" json:"date"`
	OrderNo    string         `gorm:"column:order_no" json:"order_no" binding:"required"`
	TrackingNo string         `gorm:"column:tracking_no" json:"tracking_no"`
	Brand      string         `gorm:"column:brand" json:"brand"`
	Operator   string         `gorm:"column:operator" json:"operator"`
	VideoKey   string         `gorm:"column:video_key" json:"video_key"`
	Status     string         `gorm:"column:status;default:completed" json:"status"`
	Notes      string         `gorm:"column:notes" json:"notes"`
	UpdatedBy  string         `gorm:"column:updated_by" json:"updated_by"`
	CreatedAt  time.Time      `json:"created_at"`
	UpdatedAt  time.Time      `json:"updated_at"`
	DeletedAt  gorm.DeletedAt `gorm:"index" json:"-"`
}
