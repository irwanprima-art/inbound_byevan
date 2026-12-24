import { useCallback, useEffect, useMemo, useState } from 'react';
import { Card, Col, DatePicker, Empty, Progress, Row, Space, Spin, Statistic, Table, Typography, message } from 'antd';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { isAxiosError } from 'axios';
import { vasJobsApi, type VasJob } from '../api/client';

const { Title, Text } = Typography;

const VAS_TYPES = ['Barcode', 'Hardbundle', 'Bundling', 'Repacking', 'Sticker', 'Polybag', 'Other'];
const ITEM_TYPES = ['Barang Jual', 'Gimmick'];
const STATUS_COLORS: Record<VasJob['status'], string> = {
    WAITING: '#fbbf24',
    'IN PROGRESS': '#60a5fa',
    COMPLETED: '#34d399',
};

interface VasTypeSummary {
    key: string;
    vasType: string;
    jobs: number;
    waiting: number;
    inProgress: number;
    completed: number;
    targetQuantity: number;
    actualQuantity: number;
}

interface ItemTypeSummary {
    key: string;
    itemType: string;
    jobs: number;
    targetQuantity: number;
    actualQuantity: number;
}

interface OperatorSummary {
    key: string;
    operator: string;
    jobs: number;
    waiting: number;
    inProgress: number;
    completed: number;
    targetQuantity: number;
    actualQuantity: number;
}

function isWithinDateRange(job: VasJob, dateRange: [Dayjs, Dayjs] | null) {
    if (!dateRange) return true;
    const createdAt = dayjs(job.created_at);
    return createdAt.isValid()
        && !createdAt.isBefore(dateRange[0].startOf('day'))
        && !createdAt.isAfter(dateRange[1].endOf('day'));
}

function StatCard({ title, value, color }: { title: string; value: number; color: string }) {
    return (
        <Card size="small" style={{ height: '100%', borderTop: `3px solid ${color}` }}>
            <Statistic title={title} value={value} valueStyle={{ color, fontWeight: 700 }} />
        </Card>
    );
}

export default function VasDashboardPage() {
    const [jobs, setJobs] = useState<VasJob[]>([]);
    const [loading, setLoading] = useState(true);
    const [dateRange, setDateRange] = useState<[Dayjs, Dayjs] | null>(null);

    const loadJobs = useCallback(async () => {
        setLoading(true);
        try {
            const response = await vasJobsApi.list();
            setJobs(response.data);
        } catch (error) {
            const serverMessage = isAxiosError<{ error?: string }>(error)
                ? error.response?.data?.error
                : undefined;
            message.error(serverMessage || 'Gagal memuat data VAS Dashboard');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadJobs();
    }, [loadJobs]);

    const filteredJobs = useMemo(
        () => jobs.filter(job => isWithinDateRange(job, dateRange)),
        [dateRange, jobs],
    );

    const summary = useMemo(() => ({
        total: filteredJobs.length,
        waiting: filteredJobs.filter(job => job.status === 'WAITING').length,
        inProgress: filteredJobs.filter(job => job.status === 'IN PROGRESS').length,
        completed: filteredJobs.filter(job => job.status === 'COMPLETED').length,
        targetQuantity: filteredJobs.reduce((total, job) => total + job.target_quantity, 0),
        actualQuantity: filteredJobs.reduce((total, job) => total + job.actual_quantity, 0),
    }), [filteredJobs]);

    const vasTypeSummaries = useMemo<VasTypeSummary[]>(() => VAS_TYPES
        .map(vasType => {
            const typeJobs = filteredJobs.filter(job => job.vas_type === vasType);
            return {
                key: vasType,
                vasType,
                jobs: typeJobs.length,
                waiting: typeJobs.filter(job => job.status === 'WAITING').length,
                inProgress: typeJobs.filter(job => job.status === 'IN PROGRESS').length,
                completed: typeJobs.filter(job => job.status === 'COMPLETED').length,
                targetQuantity: typeJobs.reduce((total, job) => total + job.target_quantity, 0),
                actualQuantity: typeJobs.reduce((total, job) => total + job.actual_quantity, 0),
            };
        })
        .filter(row => row.jobs > 0), [filteredJobs]);

    const itemTypeSummaries = useMemo<ItemTypeSummary[]>(() => [
        ...ITEM_TYPES,
        ...(filteredJobs.some(job => !ITEM_TYPES.includes(job.item_type)) ? ['Belum diisi'] : []),
    ].map(itemType => {
        const typeJobs = filteredJobs.filter(job => (
            (job.item_type || 'Belum diisi') === itemType
        ));
        return {
            key: itemType,
            itemType,
            jobs: typeJobs.length,
            targetQuantity: typeJobs.reduce((total, job) => total + job.target_quantity, 0),
            actualQuantity: typeJobs.reduce((total, job) => total + job.actual_quantity, 0),
        };
    }).filter(row => row.jobs > 0), [filteredJobs]);

    const operatorSummaries = useMemo<OperatorSummary[]>(() => {
        const summaries = new Map<string, OperatorSummary>();
        filteredJobs.forEach(job => {
            const operator = job.assigned_operator.trim() || 'Belum ditentukan';
            const summary = summaries.get(operator) ?? {
                key: operator,
                operator,
                jobs: 0,
                waiting: 0,
                inProgress: 0,
                completed: 0,
                targetQuantity: 0,
                actualQuantity: 0,
            };
            summary.jobs += 1;
            if (job.status === 'WAITING') summary.waiting += 1;
            if (job.status === 'IN PROGRESS') summary.inProgress += 1;
            if (job.status === 'COMPLETED') summary.completed += 1;
            summary.targetQuantity += job.target_quantity;
            summary.actualQuantity += job.actual_quantity;
            summaries.set(operator, summary);
        });
        return Array.from(summaries.values()).sort(
            (left, right) => right.jobs - left.jobs || left.operator.localeCompare(right.operator),
        );
    }, [filteredJobs]);

    const completionPercent = summary.targetQuantity > 0
        ? Math.min(100, Math.round((summary.actualQuantity / summary.targetQuantity) * 100))
        : 0;

    return (
        <div style={{ paddingBottom: 24 }}>
            <Row justify="space-between" align="middle" gutter={[16, 16]} style={{ marginBottom: 24 }}>
                <Col>
                    <Title level={2} style={{ margin: 0 }}>VAS Dashboard</Title>
                    <Text type="secondary">Ringkasan pekerjaan VAS berdasarkan tanggal job dibuat.</Text>
                </Col>
                <Col>
                    <DatePicker.RangePicker
                        value={dateRange}
                        onChange={dates => setDateRange(dates?.[0] && dates[1] ? [dates[0], dates[1]] : null)}
                        format="DD/MM/YYYY"
                        placeholder={['Dari Tanggal', 'Sampai Tanggal']}
                        allowClear
                    />
                </Col>
            </Row>

            <Spin spinning={loading}>
                <Space direction="vertical" size="large" style={{ width: '100%' }}>
                    <Row gutter={[16, 16]}>
                        <Col xs={12} lg={6}><StatCard title="Total Jobs" value={summary.total} color="#818cf8" /></Col>
                        <Col xs={12} lg={6}><StatCard title="Waiting" value={summary.waiting} color={STATUS_COLORS.WAITING} /></Col>
                        <Col xs={12} lg={6}><StatCard title="In Progress" value={summary.inProgress} color={STATUS_COLORS['IN PROGRESS']} /></Col>
                        <Col xs={12} lg={6}><StatCard title="Completed" value={summary.completed} color={STATUS_COLORS.COMPLETED} /></Col>
                    </Row>

                    <Row gutter={[16, 16]}>
                        <Col xs={24} md={8}>
                            <Card size="small">
                                <Statistic title="Target Quantity" value={summary.targetQuantity} />
                            </Card>
                        </Col>
                        <Col xs={24} md={8}>
                            <Card size="small">
                                <Statistic title="Actual Quantity" value={summary.actualQuantity} />
                            </Card>
                        </Col>
                        <Col xs={24} md={8}>
                            <Card size="small">
                                <Text type="secondary">Progress terhadap target</Text>
                                <Progress percent={completionPercent} status={completionPercent >= 100 ? 'success' : 'active'} />
                            </Card>
                        </Col>
                    </Row>

                    <Row gutter={[16, 16]}>
                        <Col xs={24} xl={16}>
                            <Card title="Ringkasan per VAS Type" size="small">
                                <Table<VasTypeSummary>
                                    rowKey="key"
                                    size="small"
                                    pagination={false}
                                    dataSource={vasTypeSummaries}
                                    locale={{ emptyText: <Empty description="Tidak ada job pada periode ini" /> }}
                                    columns={[
                                        { title: 'VAS Type', dataIndex: 'vasType', key: 'vasType' },
                                        { title: 'Total Jobs', dataIndex: 'jobs', key: 'jobs', align: 'right' },
                                        { title: 'Waiting', dataIndex: 'waiting', key: 'waiting', align: 'right' },
                                        { title: 'In Progress', dataIndex: 'inProgress', key: 'inProgress', align: 'right' },
                                        { title: 'Completed', dataIndex: 'completed', key: 'completed', align: 'right' },
                                        { title: 'Target Qty', dataIndex: 'targetQuantity', key: 'targetQuantity', align: 'right' },
                                        { title: 'Actual Qty', dataIndex: 'actualQuantity', key: 'actualQuantity', align: 'right' },
                                    ]}
                                    scroll={{ x: 700 }}
                                />
                            </Card>
                        </Col>
                        <Col xs={24} xl={8}>
                            <Card title="Ringkasan per Item Type" size="small">
                                <Table<ItemTypeSummary>
                                    rowKey="key"
                                    size="small"
                                    pagination={false}
                                    dataSource={itemTypeSummaries}
                                    locale={{ emptyText: <Empty description="Tidak ada job pada periode ini" /> }}
                                    columns={[
                                        { title: 'Item Type', dataIndex: 'itemType', key: 'itemType' },
                                        { title: 'Jobs', dataIndex: 'jobs', key: 'jobs', align: 'right' },
                                        { title: 'Target Qty', dataIndex: 'targetQuantity', key: 'targetQuantity', align: 'right' },
                                        { title: 'Actual Qty', dataIndex: 'actualQuantity', key: 'actualQuantity', align: 'right' },
                                    ]}
                                    scroll={{ x: 400 }}
                                />
                            </Card>
                        </Col>
                    </Row>

                    <Card title="Ringkasan per Operator" size="small">
                        <Table<OperatorSummary>
                            rowKey="key"
                            size="small"
                            pagination={false}
                            dataSource={operatorSummaries}
                            locale={{ emptyText: <Empty description="Tidak ada job pada periode ini" /> }}
                            columns={[
                                { title: 'Operator', dataIndex: 'operator', key: 'operator' },
                                { title: 'Total Jobs', dataIndex: 'jobs', key: 'jobs', align: 'right' },
                                { title: 'Waiting', dataIndex: 'waiting', key: 'waiting', align: 'right' },
                                { title: 'In Progress', dataIndex: 'inProgress', key: 'inProgress', align: 'right' },
                                { title: 'Completed', dataIndex: 'completed', key: 'completed', align: 'right' },
                                { title: 'Target Qty', dataIndex: 'targetQuantity', key: 'targetQuantity', align: 'right' },
                                { title: 'Actual Qty', dataIndex: 'actualQuantity', key: 'actualQuantity', align: 'right' },
                            ]}
                            scroll={{ x: 700 }}
                        />
                    </Card>
                </Space>
            </Spin>
        </div>
    );
}
