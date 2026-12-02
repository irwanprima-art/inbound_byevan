import { DatePicker, Form, Input, InputNumber } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import DataPage from '../components/DataPage';
import { inventoryTransferOrdersApi } from '../api/client';
import dayjs from 'dayjs';

interface InventoryTransferOrder {
    id: number;
    date_out: string;
    transfer_order_no: string;
    sku: string;
    description: string;
    out_qty: number;
    wh_from: string;
    qty_in: number;
    wh_to: string;
    date_in: string;
}

const columns: ColumnsType<InventoryTransferOrder> = [
    { title: 'Tgl Out', dataIndex: 'date_out', key: 'date_out', sorter: (a, b) => a.date_out.localeCompare(b.date_out) },
    { title: 'No Transfer Order', dataIndex: 'transfer_order_no', key: 'transfer_order_no', width: 180 },
    { title: 'SKU', dataIndex: 'sku', key: 'sku', width: 140 },
    { title: 'Desc', dataIndex: 'description', key: 'description', width: 240 },
    { title: 'Out Qty', dataIndex: 'out_qty', key: 'out_qty', width: 100 },
    { title: 'WH From', dataIndex: 'wh_from', key: 'wh_from', width: 130 },
    { title: 'Qty In', dataIndex: 'qty_in', key: 'qty_in', width: 100 },
    { title: 'WH To', dataIndex: 'wh_to', key: 'wh_to', width: 130 },
    { title: 'Tgl In', dataIndex: 'date_in', key: 'date_in', sorter: (a, b) => a.date_in.localeCompare(b.date_in) },
];

const formFields = (
    <>
        <Form.Item
            name="date_out"
            label="Tgl Out"
            rules={[{ required: true, message: 'Tgl Out wajib diisi' }]}
            getValueProps={value => ({ value: value ? dayjs(value) : null })}
            normalize={value => value ? dayjs(value).format('YYYY-MM-DD') : ''}
        >
            <DatePicker style={{ width: '100%' }} format="YYYY-MM-DD" />
        </Form.Item>
        <Form.Item name="transfer_order_no" label="No Transfer Order" rules={[{ required: true, message: 'No Transfer Order wajib diisi' }]}>
            <Input />
        </Form.Item>
        <Form.Item name="sku" label="SKU" rules={[{ required: true, message: 'SKU wajib diisi' }]}>
            <Input />
        </Form.Item>
        <Form.Item name="description" label="Desc">
            <Input />
        </Form.Item>
        <Form.Item name="out_qty" label="Out Qty">
            <InputNumber min={0} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="wh_from" label="WH From">
            <Input />
        </Form.Item>
        <Form.Item name="qty_in" label="Qty In">
            <InputNumber min={0} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="wh_to" label="WH To">
            <Input />
        </Form.Item>
        <Form.Item
            name="date_in"
            label="Tgl In"
            getValueProps={value => ({ value: value ? dayjs(value) : null })}
            normalize={value => value ? dayjs(value).format('YYYY-MM-DD') : ''}
        >
            <DatePicker style={{ width: '100%' }} format="YYYY-MM-DD" />
        </Form.Item>
    </>
);

const csvHeaders = [
    'date_out',
    'transfer_order_no',
    'sku',
    'description',
    'out_qty',
    'wh_from',
    'qty_in',
    'wh_to',
    'date_in',
];

const columnMap: Record<string, string> = {
    'Tgl Out': 'date_out',
    'No Transfer Order': 'transfer_order_no',
    'SKU': 'sku',
    'Desc': 'description',
    'Out Qty': 'out_qty',
    'WH From': 'wh_from',
    'Qty In': 'qty_in',
    'WH To': 'wh_to',
    'Tgl In': 'date_in',
};

export default function InventoryTransferOrderPage() {
    return (
        <DataPage<InventoryTransferOrder>
            title="Inventory Transfer Order"
            api={inventoryTransferOrdersApi}
            columns={columns}
            formFields={formFields}
            csvHeaders={csvHeaders}
            columnMap={columnMap}
            numberFields={['out_qty', 'qty_in']}
            dateField="date_out"
        />
    );
}
