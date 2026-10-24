import 'react';
import { Button, Form, Input, Select, Space, Tag } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { FilterDropdownProps } from 'antd/es/table/interface';
import DataPage from '../components/DataPage';
import { employeesApi } from '../api/client';

interface EmployeeRecord {
    id: number;
    nik: string;
    name: string;
    status: string;
    is_active: string;
}

const createTextFilter = (label: string) => ({
    filterDropdown: ({ setSelectedKeys, selectedKeys, confirm, clearFilters }: FilterDropdownProps) => (
        <div style={{ padding: 8 }} onKeyDown={event => event.stopPropagation()}>
            <Input
                autoFocus
                placeholder={`Cari ${label}`}
                value={selectedKeys[0]}
                onChange={event => setSelectedKeys(event.target.value ? [event.target.value] : [])}
                onPressEnter={() => confirm()}
                style={{ marginBottom: 8, display: 'block' }}
            />
            <Space>
                <Button
                    size="small"
                    onClick={() => {
                        clearFilters?.();
                        confirm();
                    }}
                >
                    Reset
                </Button>
                <Button type="primary" size="small" icon={<SearchOutlined />} onClick={() => confirm()}>
                    Filter
                </Button>
            </Space>
        </div>
    ),
    filterIcon: (filtered: boolean) => <SearchOutlined style={{ color: filtered ? '#1677ff' : undefined }} />,
});

const columns: ColumnsType<EmployeeRecord> = [
    {
        title: 'NIK', dataIndex: 'nik', key: 'nik',
        sorter: (a, b) => a.nik?.localeCompare(b.nik),
        ...createTextFilter('NIK'),
    },
    {
        title: 'Name', dataIndex: 'name', key: 'name',
        sorter: (a, b) => a.name?.localeCompare(b.name),
        ...createTextFilter('Nama'),
    },
    {
        title: 'Status', dataIndex: 'status', key: 'status',
        filters: [
            { text: 'Reguler', value: 'Reguler' },
            { text: 'Tambahan', value: 'Tambahan' },
        ],
        filterMultiple: false,
        render: (v: string) => {
            if (v === 'Reguler') return <Tag color="blue">Reguler</Tag>;
            if (v === 'Tambahan') return <Tag color="orange">Tambahan</Tag>;
            return v || '-';
        },
    },
    {
        title: 'Keterangan', dataIndex: 'is_active', key: 'is_active',
        filters: [
            { text: 'Active', value: 'Active' },
            { text: 'Inactive', value: 'Inactive' },
        ],
        filterMultiple: false,
        render: (v: string) => {
            if (v === 'Inactive') return <Tag color="red">Inactive</Tag>;
            return <Tag color="green">Active</Tag>;
        },
    },
];

const formFields = (
    <>
        <Form.Item name="nik" label="NIK" rules={[{ required: true }]}><Input /></Form.Item>
        <Form.Item name="name" label="Name" rules={[{ required: true }]}><Input /></Form.Item>
        <Form.Item name="status" label="Status" rules={[{ required: true }]}>
            <Select options={[
                { label: 'Reguler', value: 'Reguler' },
                { label: 'Tambahan', value: 'Tambahan' },
            ]} placeholder="Pilih status" />
        </Form.Item>
        <Form.Item name="is_active" label="Keterangan" initialValue="Active">
            <Select options={[
                { label: 'Active', value: 'Active' },
                { label: 'Inactive', value: 'Inactive' },
            ]} />
        </Form.Item>
    </>
);

const csvHeaders = ['nik', 'name', 'status', 'is_active'];

const columnMap: Record<string, string> = {};
const numberFields: string[] = [];

export default function EmployeesPage() {
    return (
        <DataPage
            title="Employees"
            api={employeesApi}
            columns={columns}
            formFields={formFields}
            csvHeaders={csvHeaders}
            columnMap={columnMap}
            numberFields={numberFields}
            columnSearchFields={['nik', 'name']}
        />
    );
}
