import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
    baseURL: API_BASE,
    headers: { 'Content-Type': 'application/json' },
});

// Attach JWT token to every request
api.interceptors.request.use((config) => {
    const token = localStorage.getItem('token');
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

// Handle 401 errors (token expired)
api.interceptors.response.use(
    (response) => response,
    (error) => {
        if (error.response?.status === 401) {
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            window.location.href = '/login';
        }
        return Promise.reject(error);
    }
);

// Auth
export const authApi = {
    login: (username: string, password: string) =>
        api.post('/auth/login', { username, password }),
    me: () => api.get('/auth/me'),
};

// Generic CRUD for any resource
export function createResourceApi(resource: string) {
    return {
        list: (params?: Record<string, any>) => api.get(`/${resource}`, { params }),
        get: (id: number) => api.get(`/${resource}/${id}`),
        create: (data: Record<string, unknown>) => api.post(`/${resource}`, data),
        update: (id: number, data: Record<string, unknown>) => api.put(`/${resource}/${id}`, data),
        remove: (id: number) => api.delete(`/${resource}/${id}`),
        bulkDelete: (ids: number[]) => api.post(`/${resource}/bulk-delete`, { ids }),
        bulkDeleteFiltered: (params: Record<string, string>) =>
            api.post(`/${resource}/bulk-delete-filtered`, { confirm: true }, { params }),
        sync: (data: Record<string, unknown>[]) => api.post(`/${resource}/sync`, { data, confirm: true }),
        batchImport: (data: Record<string, unknown>[]) => api.post(`/${resource}/import`, { data }),
    };
}

// Pre-built resource APIs
export const arrivalsApi = createResourceApi('arrivals');
export const transactionsApi = createResourceApi('transactions');
export const vasApi = createResourceApi('vas');
// DCC: light endpoint for distinct filter dropdown values (brand/zone)
export const dccApi = {
    ...createResourceApi('dcc'),
    listOptions: () => api.get('/dcc/options', { params: { fields: 'brand,zone' } }),
};
export const damagesApi = createResourceApi('damages');
export const sohApi = createResourceApi('soh');
export const qcReturnsApi = createResourceApi('qc-returns');
export const locationsApi = createResourceApi('locations');
export const attendancesApi = createResourceApi('attendances');
export interface Employee {
    id: number;
    nik: string;
    name: string;
    status: string;
    is_active: string;
}
export const employeesApi = {
    ...createResourceApi('employees'),
    list: () => api.get<Employee[]>('/employees'),
};
export const productivityApi = createResourceApi('project-productivities');
export const unloadingsApi = createResourceApi('unloadings');
export const schedulesApi = createResourceApi('schedules');
export const briefingsApi = createResourceApi('briefings');
export const dailyInboundSchedulesApi = createResourceApi('daily-inbound-schedules');
export const beritaAcaraApi = createResourceApi('berita-acara');
export const stockOpnamesApi = createResourceApi('stock-opnames');
export const additionalMpApi = createResourceApi('additional-mp');
export const masterItemsApi = createResourceApi('master-items');
export const inboundRejectionsApi = createResourceApi('inbound-rejections');
export const inboundCasesApi = createResourceApi('inbound-cases');
export const returnTransactionsApi = createResourceApi('return-transactions');
export const returnReceivesApi = createResourceApi('return-receives');
export const rejectReturnsApi = createResourceApi('reject-returns');
export const orderPerBrandsApi = createResourceApi('order-per-brands');
export const workflowsApi = createResourceApi('workflows');
export const inventoryProjectsApi = createResourceApi('inventory-projects');
export const inventoryTransferOrdersApi = createResourceApi('inventory-transfer-orders');
export const heatmapOverridesApi = createResourceApi('heatmap-overrides');
export interface VasJob {
    id: number;
    job_id: string;
    vas_type: string;
    item_type: 'Barang Jual' | 'Gimmick';
    brand: string;
    sku_code: string;
    product_name: string;
    original_barcode: string;
    new_barcode: string;
    target_quantity: number;
    actual_quantity: number;
    assigned_operator: string;
    remarks: string;
    status: 'WAITING' | 'IN PROGRESS' | 'COMPLETED';
    started_at: string | null;
    completed_at: string | null;
    duration_seconds: number;
    created_by: string;
    created_at: string;
}

export interface VasJobInput {
    vas_type: string;
    item_type: VasJob['item_type'];
    brand: string;
    sku_code: string;
    target_quantity: number;
    assigned_operator: string;
    remarks?: string;
    started_at?: string;
    completed_at?: string;
}

export const vasJobsApi = {
    list: () => api.get<VasJob[]>('/vas-jobs'),
    create: (data: VasJobInput) => api.post<VasJob>('/vas-jobs', data),
    update: (id: number, data: VasJobInput) => api.put<VasJob>(`/vas-jobs/${id}`, data),
    start: (id: number) => api.post<VasJob>(`/vas-jobs/${id}/start`),
    end: (id: number, actual_quantity: number) =>
        api.post<VasJob>(`/vas-jobs/${id}/end`, { actual_quantity }),
};

export interface LpnLabel {
    id: number;
    lpn: string;
    type: string;
}

export const lpnLabelsApi = {
    generate: (type: 'inspect' | 'putaway' | 'transfer', quantity: number) =>
        api.post<{ labels: LpnLabel[] }>('/tools/lpn-labels/generate', { type, quantity }),
};

// Unboxing API (custom endpoints for video upload)
export const unboxingApi = {
    list: (params?: Record<string, any>) => api.get('/unboxings', { params }),
    upload: (formData: FormData) => api.post('/unboxings/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 120000, // 2 min timeout for video upload
    }),
    getVideoUrl: (id: number, download?: boolean) => api.get(`/unboxings/${id}/video${download ? '?download=true' : ''}`),
    remove: (id: number) => api.delete(`/unboxings/${id}`),
};

// User management API (custom endpoints)
export const usersApi = {
    list: () => api.get('/users'),
    create: (data: { username: string; password: string; role: string }) => api.post('/users', data),
    changePassword: (id: number, data: { current_password?: string; new_password: string }) => api.put(`/users/${id}/password`, data),
    changeRole: (id: number, role: string) => api.put(`/users/${id}/role`, { role }),
    remove: (id: number) => api.delete(`/users/${id}`),
};

// Public API (no auth required) for Key Account pages
const publicAxios = axios.create({
    baseURL: API_BASE,
    headers: { 'Content-Type': 'application/json' },
});
export const publicApi = {
    sohList: () => publicAxios.get('/public/soh'),
    locationsList: () => publicAxios.get('/public/locations'),
    beritaAcaraList: () => publicAxios.get('/public/berita-acara'),
    beritaAcaraCreate: (data: Record<string, unknown>) => publicAxios.post('/public/berita-acara', data),
};

export default api;
