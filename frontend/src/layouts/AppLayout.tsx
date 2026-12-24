import React, { useState, useEffect, useCallback } from 'react';
import { Layout, Menu, Typography, Avatar, Dropdown, Space, Button } from 'antd';
import {
    DashboardOutlined, InboxOutlined, SwapOutlined, ToolOutlined,
    CheckCircleOutlined, WarningOutlined, DatabaseOutlined, RollbackOutlined, AuditOutlined,
    EnvironmentOutlined, IdcardOutlined, ClockCircleOutlined,
    LineChartOutlined, LogoutOutlined, UserOutlined, MenuFoldOutlined, MenuUnfoldOutlined,
    CloseOutlined, CarOutlined, CalendarOutlined, FileTextOutlined, TeamOutlined,
    ShoppingOutlined, BarChartOutlined, NodeIndexOutlined, ProjectOutlined, PrinterOutlined
    } from '@ant-design/icons';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth, hasPageAccess } from '../contexts/AuthContext';
import ActivePageProvider from '../contexts/ActivePageProvider';

// Lazy imports for all pages
import DashboardPage from '../pages/DashboardPage';
import ArrivalsPage from '../pages/ArrivalsPage';
import TransactionsPage from '../pages/TransactionsPage';
import VasPage from '../pages/VasPage';
import DccPage from '../pages/DccPage';
import DamagePage from '../pages/DamagePage';
import SohPage from '../pages/SohPage';
import QcReturnPage from '../pages/QcReturnPage';
import LocationPage from '../pages/LocationPage';
import AttendancePage from '../pages/AttendancePage';
import EmployeesPage from '../pages/EmployeesPage';
import ProductivityPage from '../pages/ProductivityPage';
import UnloadingPage from '../pages/UnloadingPage';
import SchedulePage from '../pages/SchedulePage';
import BriefingPage from '../pages/BriefingPage';
import AdditionalMpPage from '../pages/AdditionalMpPage';
import BeritaAcaraPage from '../pages/BeritaAcaraPage';
import StockOpnamePage from '../pages/StockOpnamePage';
import MasterItemPage from '../pages/MasterItemPage';
import BeritaAcaraInventoryPage from '../pages/BeritaAcaraInventoryPage';
import SettingsPage from '../pages/SettingsPage';
import InboundRejectionPage from '../pages/InboundRejectionPage';
import InboundCasePage from '../pages/InboundCasePage';
import MonthlyReportPage from '../pages/MonthlyReportPage';
import ReturnReceivePage from '../pages/ReturnReceivePage';
import ReturnTransactionPage from '../pages/ReturnTransactionPage';
import RejectReturnPage from '../pages/RejectReturnPage';
import OrderPerBrandPage from '../pages/OrderPerBrandPage';
import WorkflowPage from '../pages/WorkflowPage';
import InventoryProjectPage from '../pages/InventoryProjectPage';
import InventoryTransferOrderPage from '../pages/InventoryTransferOrderPage';
import QuarantineLabelPage from '../pages/QuarantineLabelPage';
import LpnToolsPage from '../pages/LpnToolsPage';
import VasJobCardsPage from '../pages/VasJobCardsPage';
import VasDashboardPage from '../pages/VasDashboardPage';

const { Header, Sider, Content } = Layout;
const { Text } = Typography;

const ROLE_LABELS: Record<string, string> = {
    supervisor: 'Supervisor',
    leader: 'Leader',
    admin_inbound: 'Admin Inbound',
    admin_inventory: 'Admin Inventory',
};

interface NavItem {
    key: string;
    icon: React.ReactNode;
    label: string;
    group?: string;
}

const NAV_ITEMS: NavItem[] = [
    { key: '/monthly-report', icon: <BarChartOutlined />, label: 'Monthly Report' },
    { key: '/', icon: <DashboardOutlined />, label: 'Dashboard' },
    { key: '/return-receive', icon: <InboxOutlined />, label: 'Return Receive', group: 'return_order' },
    { key: '/return-transaction', icon: <SwapOutlined />, label: 'Return Transaction', group: 'return_order' },
    { key: '/reject-return', icon: <WarningOutlined />, label: 'Reject Return', group: 'return_order' },
    { key: '/order-per-brand', icon: <BarChartOutlined />, label: 'Order per Brand', group: 'return_order' },
    { key: '/arrivals', icon: <InboxOutlined />, label: 'Inbound Arrival', group: 'inbound' },
    { key: '/transactions', icon: <SwapOutlined />, label: 'Inbound Transaction', group: 'inbound' },
    { key: '/unloading', icon: <CarOutlined />, label: 'Inbound Unloading', group: 'inbound' },
    { key: '/vas', icon: <ToolOutlined />, label: 'VAS', group: 'inbound' },
    { key: '/vas-jobs', icon: <ToolOutlined />, label: 'VAS Job Card', group: 'vas_job_cards' },
    { key: '/vas-dashboard', icon: <DashboardOutlined />, label: 'VAS Dashboard', group: 'vas_job_cards' },
    { key: '/berita-acara', icon: <FileTextOutlined />, label: 'Berita Acara', group: 'inbound' },
    { key: '/inbound-rejection', icon: <WarningOutlined />, label: 'Tolakan Inbound', group: 'inbound' },
    { key: '/inbound-case', icon: <AuditOutlined />, label: 'Case Inbound', group: 'inbound' },
    { key: '/locations', icon: <EnvironmentOutlined />, label: 'Master Location', group: 'inventory' },
    { key: '/master-items', icon: <ShoppingOutlined />, label: 'Master Item', group: 'inventory' },
    { key: '/soh', icon: <DatabaseOutlined />, label: 'Stock on Hand', group: 'inventory' },
    { key: '/dcc', icon: <CheckCircleOutlined />, label: 'Daily Cycle Count', group: 'inventory' },
    { key: '/stock-opname', icon: <AuditOutlined />, label: 'Stock Opname', group: 'inventory' },
    { key: '/damages', icon: <WarningOutlined />, label: 'Project Damage', group: 'inventory' },
    { key: '/qc-returns', icon: <RollbackOutlined />, label: 'QC Return', group: 'inventory' },
    { key: '/berita-acara-inventory', icon: <FileTextOutlined />, label: 'Berita Acara', group: 'inventory' },
    { key: '/inventory-project', icon: <ProjectOutlined />, label: 'Inventory Project', group: 'inventory' },
    { key: '/inventory-transfer-order', icon: <SwapOutlined />, label: 'Transfer Order', group: 'inventory' },
    { key: '/quarantine-label', icon: <PrinterOutlined />, label: 'Quarantine Label', group: 'inventory' },
    { key: '/tools/lpn-labels', icon: <PrinterOutlined />, label: 'LPN Label', group: 'tools' },
    { key: '/attendance', icon: <ClockCircleOutlined />, label: 'Attendance', group: 'manpower' },
    { key: '/employees', icon: <IdcardOutlined />, label: 'Employees', group: 'manpower' },
    { key: '/productivity', icon: <LineChartOutlined />, label: 'Productivity', group: 'manpower' },
    { key: '/schedule', icon: <CalendarOutlined />, label: 'Schedule', group: 'manpower' },
    { key: '/briefing', icon: <FileTextOutlined />, label: 'Briefing', group: 'manpower' },
    { key: '/additional-mp', icon: <TeamOutlined />, label: 'Additional MP', group: 'manpower' },
    { key: '/workflow', icon: <NodeIndexOutlined />, label: 'Workflow', group: 'workflow' },
];

const PAGE_ID_MAP: Record<string, string> = {
    '/': 'dashboard',
    '/monthly-report': 'monthly-report',
    '/return-receive': 'return-receive',
    '/return-transaction': 'return-transaction',
    '/reject-return': 'reject-return',
    '/order-per-brand': 'order-per-brand',
    '/arrivals': 'inbound-arrival',
    '/transactions': 'inbound-transaction',
    '/unloading': 'inbound-unloading',
    '/vas': 'vas',
    '/vas-jobs': 'vas-job-cards',
    '/vas-dashboard': 'vas-dashboard',
    '/dcc': 'daily-cycle-count',
    '/stock-opname': 'stock-opname',
    '/damages': 'project-damage',
    '/soh': 'stock-on-hand',
    '/qc-returns': 'qc-return',
    '/locations': 'master-location',
    '/master-items': 'master-item',
    '/attendance': 'attendance',
    '/employees': 'employees',
    '/productivity': 'productivity',
    '/schedule': 'schedule',
    '/briefing': 'briefing',
    '/additional-mp': 'additional-mp',
    '/berita-acara': 'berita-acara',
    '/berita-acara-inventory': 'berita-acara-inventory',
    '/inbound-rejection': 'inbound-rejection',
    '/inbound-case': 'inbound-case',
    '/workflow': 'workflow',
    '/inventory-project': 'inventory-project',
    '/inventory-transfer-order': 'inventory-transfer-order',
    '/quarantine-label': 'quarantine-label',
    '/tools/lpn-labels': 'lpn-tools',
};

// Map route key → component
const PAGE_COMPONENTS: Record<string, React.ReactNode> = {
    '/': <DashboardPage />,
    '/monthly-report': <MonthlyReportPage />,
    '/return-receive': <ReturnReceivePage />,
    '/return-transaction': <ReturnTransactionPage />,
    '/reject-return': <RejectReturnPage />,
    '/order-per-brand': <OrderPerBrandPage />,
    '/arrivals': <ArrivalsPage />,
    '/transactions': <TransactionsPage />,
    '/unloading': <UnloadingPage />,
    '/vas': <VasPage />,
    '/vas-jobs': <VasJobCardsPage />,
    '/vas-dashboard': <VasDashboardPage />,
    '/dcc': <DccPage />,
    '/stock-opname': <StockOpnamePage />,
    '/damages': <DamagePage />,
    '/soh': <SohPage />,
    '/qc-returns': <QcReturnPage />,
    '/locations': <LocationPage />,
    '/master-items': <MasterItemPage />,
    '/attendance': <AttendancePage />,
    '/employees': <EmployeesPage />,
    '/productivity': <ProductivityPage />,
    '/schedule': <SchedulePage />,
    '/briefing': <BriefingPage />,
    '/additional-mp': <AdditionalMpPage />,
    '/berita-acara': <BeritaAcaraPage />,
    '/berita-acara-inventory': <BeritaAcaraInventoryPage />,
    '/inbound-rejection': <InboundRejectionPage />,
    '/inbound-case': <InboundCasePage />,
    '/workflow': <WorkflowPage />,
    '/inventory-project': <InventoryProjectPage />,
    '/inventory-transfer-order': <InventoryTransferOrderPage />,
    '/quarantine-label': <QuarantineLabelPage />,
    '/tools/lpn-labels': <LpnToolsPage />,
    '/settings': <SettingsPage />,
};

// Icon map for tabs
const ICON_MAP: Record<string, React.ReactNode> = {
    '/': <DashboardOutlined />,
    '/monthly-report': <BarChartOutlined />,
    '/return-receive': <InboxOutlined />,
    '/return-transaction': <SwapOutlined />,
    '/reject-return': <WarningOutlined />,
    '/order-per-brand': <BarChartOutlined />,
    '/arrivals': <InboxOutlined />,
    '/transactions': <SwapOutlined />,
    '/unloading': <CarOutlined />,
    '/vas': <ToolOutlined />,
    '/vas-jobs': <ToolOutlined />,
    '/vas-dashboard': <DashboardOutlined />,
    '/dcc': <CheckCircleOutlined />,
    '/stock-opname': <AuditOutlined />,
    '/damages': <WarningOutlined />,
    '/soh': <DatabaseOutlined />,
    '/qc-returns': <RollbackOutlined />,
    '/locations': <EnvironmentOutlined />,
    '/master-items': <ShoppingOutlined />,
    '/attendance': <ClockCircleOutlined />,
    '/employees': <IdcardOutlined />,
    '/productivity': <LineChartOutlined />,
    '/schedule': <CalendarOutlined />,
    '/briefing': <FileTextOutlined />,
    '/additional-mp': <TeamOutlined />,
    '/berita-acara': <FileTextOutlined />,
    '/berita-acara-inventory': <FileTextOutlined />,
    '/inventory-project': <ProjectOutlined />,
    '/inventory-transfer-order': <SwapOutlined />,
    '/quarantine-label': <PrinterOutlined />,
    '/tools/lpn-labels': <PrinterOutlined />,
    '/workflow': <NodeIndexOutlined />,
};

const LABEL_MAP: Record<string, string> = {};
NAV_ITEMS.forEach(item => { LABEL_MAP[item.key] = item.label; });
LABEL_MAP['/settings'] = 'Settings';
LABEL_MAP['/clock'] = 'Clock In/Out';

interface TabItem {
    key: string;
    label: string;
}

export default function AppLayout() {
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [collapsed, setCollapsed] = useState(false);
    const [clock, setClock] = useState('');

    // Tab state: list of open tabs + active tab
    const [openTabs, setOpenTabs] = useState<TabItem[]>([
        { key: '/', label: 'Dashboard' },
    ]);
    const [activeTab, setActiveTab] = useState('/');

    // Sync: when location changes, ensure tab is open
    useEffect(() => {
        const path = location.pathname;
        const label = LABEL_MAP[path];
        if (!label) return; // Unknown route, skip

        setOpenTabs(prev => {
            if (prev.find(t => t.key === path)) return prev;
            return [...prev, { key: path, label }];
        });
        setActiveTab(path);
    }, [location.pathname]);

    useEffect(() => {
        const tick = () => {
            const now = new Date();
            setClock(now.toLocaleString('id-ID', {
                weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
                hour: '2-digit', minute: '2-digit', second: '2-digit',
            }));
        };
        tick();
        const interval = setInterval(tick, 1000);
        return () => clearInterval(interval);
    }, []);

    const role = user?.role || '';

    const filteredItems = NAV_ITEMS.filter((item) => {
        const pageId = PAGE_ID_MAP[item.key] || '';
        return hasPageAccess(role, pageId);
    });

    // Group items
    const groups: Record<string, NavItem[]> = {};
    filteredItems.forEach((item) => {
        const group = item.group || 'main';
        if (!groups[group]) groups[group] = [];
        groups[group].push(item);
    });

    const groupLabels: Record<string, string> = {
        main: '',
        return_order: 'RETURN ORDER',
        inbound: 'INBOUND',
        inventory: 'INVENTORY',
        manpower: 'MANPOWER',
        workflow: 'WORKFLOW',
        tools: 'TOOLS',
        vas_job_cards: 'VAS',
    };

    const groupIcons: Record<string, React.ReactNode> = {
        return_order: <RollbackOutlined />,
        inbound: <InboxOutlined />,
        inventory: <DatabaseOutlined />,
        manpower: <TeamOutlined />,
        workflow: <NodeIndexOutlined />,
        tools: <ToolOutlined />,
        vas_job_cards: <ToolOutlined />,
    };

    const menuItems = Object.entries(groups).map(([group, items]) => {
        if (group === 'main') {
            return items.map((item) => ({
                key: item.key,
                icon: item.icon,
                label: item.label,
            }));
        }
        return [{
            key: group,
            icon: groupIcons[group],
            label: groupLabels[group],
            children: items.map((item) => ({
                key: item.key,
                icon: item.icon,
                label: item.label,
            })),
        }];
    }).flat();

    // Tab handlers
    const handleTabClick = useCallback((key: string) => {
        setActiveTab(key);
        navigate(key);
    }, [navigate]);

    const handleTabClose = useCallback((key: string, e: React.MouseEvent) => {
        e.stopPropagation();
        if (key === '/' && openTabs.length === 1) return; // Don't close last tab

        setOpenTabs(prev => {
            const newTabs = prev.filter(t => t.key !== key);
            if (newTabs.length === 0) {
                newTabs.push({ key: '/', label: 'Dashboard' });
            }
            // If closing active tab, switch to last tab
            if (activeTab === key) {
                const newActive = newTabs[newTabs.length - 1].key;
                setActiveTab(newActive);
                navigate(newActive);
            }
            return newTabs;
        });
    }, [activeTab, openTabs.length, navigate]);

    const handleCloseAll = useCallback(() => {
        setOpenTabs([{ key: '/', label: 'Dashboard' }]);
        setActiveTab('/');
        navigate('/');
    }, [navigate]);

    return (
        <Layout style={{ minHeight: '100vh' }}>
            <Sider
                trigger={null}
                collapsible
                collapsed={collapsed}
                width={250}
                style={{
                    background: 'linear-gradient(180deg, #0d1117 0%, #161b22 100%)',
                    borderRight: '1px solid rgba(99, 102, 241, 0.1)',
                    position: 'fixed',
                    left: 0,
                    top: 0,
                    bottom: 0,
                    height: '100vh',
                    overflowY: 'auto',
                    zIndex: 100,
                }}
            >
                <div style={{
                    height: 64, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    borderBottom: '1px solid rgba(255,255,255,0.06)',
                    gap: 8, padding: '0 12px',
                }}>
                    <svg width="32" height="32" viewBox="0 0 32 32" fill="none" style={{ flexShrink: 0 }}>
                        <rect x="2" y="2" width="28" height="28" rx="6" fill="url(#logoGrad)" />
                        <rect x="7" y="17" width="4" height="8" rx="1" fill="#c7d2fe" />
                        <rect x="14" y="12" width="4" height="13" rx="1" fill="#e0e7ff" />
                        <rect x="21" y="8" width="4" height="17" rx="1" fill="#fff" />
                        <defs><linearGradient id="logoGrad" x1="2" y1="2" x2="30" y2="30"><stop stopColor="#6366f1" /><stop offset="1" stopColor="#4f46e5" /></linearGradient></defs>
                    </svg>
                    {!collapsed && (
                        <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.15 }}>
                            <Text strong style={{ color: '#c7d2fe', fontSize: 13, letterSpacing: 0.3 }}>Report & Monitoring</Text>
                            <Text style={{ color: '#818cf8', fontSize: 14, fontWeight: 700, letterSpacing: 1 }}>System</Text>
                        </div>
                    )}
                </div>
                <Menu
                    mode="inline"
                    selectedKeys={[activeTab]}
                    onClick={({ key }) => navigate(key)}
                    items={menuItems}
                    style={{
                        background: 'transparent',
                        borderRight: 0,
                        color: 'rgba(255,255,255,0.7)',
                    }}
                    theme="dark"
                />
            </Sider>
            <Layout style={{ marginLeft: collapsed ? 80 : 250, transition: 'margin-left 0.2s' }}>
                <Header style={{
                    padding: '0 24px',
                    background: '#0d1117',
                    borderBottom: '1px solid rgba(255,255,255,0.06)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    position: 'sticky',
                    top: 0,
                    zIndex: 50,
                }}>
                    <Space>
                        <Button
                            type="text"
                            icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
                            onClick={() => setCollapsed(!collapsed)}
                            style={{ color: '#fff', fontSize: 16 }}
                        />
                        <Text style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13 }}>{clock}</Text>
                    </Space>
                    <Dropdown menu={{
                        items: [
                            { key: 'role', label: ROLE_LABELS[role] || role, disabled: true },
                            { type: 'divider' },
                            { key: 'clock', label: 'Clock In/Out', icon: <ClockCircleOutlined />, onClick: () => navigate('/clock') },
                            { key: 'settings', label: 'Settings', icon: <span style={{ fontSize: 14 }}>⚙️</span>, onClick: () => navigate('/settings') },
                            { type: 'divider' },
                            { key: 'logout', label: 'Logout', icon: <LogoutOutlined />, danger: true, onClick: logout },
                        ],
                    }}>
                        <Space style={{ cursor: 'pointer' }}>
                            <Avatar icon={<UserOutlined />} style={{ background: '#6366f1' }} />
                            <Text style={{ color: '#fff' }}>{user?.username}</Text>
                        </Space>
                    </Dropdown>
                </Header>

                {/* Tab Bar */}
                <div style={{
                    background: '#0d1117',
                    borderBottom: '1px solid rgba(255,255,255,0.06)',
                    display: 'flex',
                    overflowX: 'auto',
                    padding: '0 8px',
                    gap: 2,
                    minHeight: 38,
                    alignItems: 'flex-end',
                    position: 'sticky',
                    top: 64,
                    zIndex: 49,
                }}>
                    {openTabs.map(tab => (
                        <div
                            key={tab.key}
                            onClick={() => handleTabClick(tab.key)}
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                padding: '6px 12px',
                                cursor: 'pointer',
                                fontSize: 12,
                                color: activeTab === tab.key ? '#fff' : 'rgba(255,255,255,0.5)',
                                background: activeTab === tab.key ? '#161b22' : 'transparent',
                                borderTop: activeTab === tab.key ? '2px solid #6366f1' : '2px solid transparent',
                                borderLeft: activeTab === tab.key ? '1px solid rgba(255,255,255,0.06)' : '1px solid transparent',
                                borderRight: activeTab === tab.key ? '1px solid rgba(255,255,255,0.06)' : '1px solid transparent',
                                borderBottom: 'none',
                                borderRadius: '6px 6px 0 0',
                                transition: 'all 0.15s',
                                whiteSpace: 'nowrap',
                                userSelect: 'none',
                            }}
                        >
                            <span style={{ fontSize: 13 }}>{ICON_MAP[tab.key]}</span>
                            <span>{tab.label}</span>
                            {!(tab.key === '/' && openTabs.length === 1) && (
                                <CloseOutlined
                                    onClick={(e) => handleTabClose(tab.key, e)}
                                    style={{
                                        fontSize: 10,
                                        color: 'rgba(255,255,255,0.3)',
                                        marginLeft: 4,
                                        padding: 2,
                                        borderRadius: 3,
                                    }}
                                    onMouseEnter={(e) => (e.currentTarget.style.color = '#ff6b6b')}
                                    onMouseLeave={(e) => (e.currentTarget.style.color = 'rgba(255,255,255,0.3)')}
                                />
                            )}
                        </div>
                    ))}
                    {openTabs.length > 1 && (
                        <div
                            onClick={handleCloseAll}
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '6px 10px',
                                cursor: 'pointer',
                                fontSize: 11,
                                color: 'rgba(255,255,255,0.35)',
                                whiteSpace: 'nowrap',
                                marginLeft: 'auto',
                                borderRadius: '6px 6px 0 0',
                                transition: 'all 0.15s',
                            }}
                            onMouseEnter={(e) => { e.currentTarget.style.color = '#ff6b6b'; e.currentTarget.style.background = 'rgba(255,107,107,0.1)'; }}
                            onMouseLeave={(e) => { e.currentTarget.style.color = 'rgba(255,255,255,0.35)'; e.currentTarget.style.background = 'transparent'; }}
                        >
                            <CloseOutlined style={{ fontSize: 10 }} />
                            <span>Close All</span>
                        </div>
                    )}
                </div>

                {/* Content — render all open tabs, show only active */}
                <Content style={{
                    margin: 24,
                    padding: 24,
                    minHeight: 280,
                    background: '#161b22',
                    borderRadius: 12,
                    border: '1px solid rgba(255,255,255,0.04)',
                }}>
                    {openTabs.map(tab => (
                        <div
                            key={tab.key}
                            style={{ display: activeTab === tab.key ? 'block' : 'none' }}
                        >
                            <ActivePageProvider active={activeTab === tab.key}>
                                {PAGE_COMPONENTS[tab.key]}
                            </ActivePageProvider>
                        </div>
                    ))}
                </Content>
            </Layout>
        </Layout>
    );
}
