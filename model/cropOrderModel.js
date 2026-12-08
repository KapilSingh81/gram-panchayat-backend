import { DataTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import { toIST } from "../utils/dateFormate.js";
import { jsonArrayField } from "../utils/helper.js";
import customerModel from "./customerModel.js";
import userModel from "./userModel.js";

export const ORDER_STATUSES = [
    "PAYMENT_PENDING",
    "ORDER_PLACED",
    "CONFIRMED",
    "PACKED",
    "SHIPPED",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "CANCELLED",
];

export const PAYMENT_METHODS = ["UPI", "CARD", "NET_BANKING", "COD"];
export const PAYMENT_STATUSES = ["PENDING", "PAID", "FAILED", "COD_PENDING"];

const cropOrderModel = dbConnect.define(
    "crop_orders",
    {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true,
            allowNull: false,
        },
        orderNumber: {
            type: DataTypes.STRING(40),
            allowNull: false,
        },
        checkoutGroupId: {
            type: DataTypes.STRING(40),
            allowNull: false,
        },
        customerId: {
            type: DataTypes.UUID,
            allowNull: false,
        },
        villagerId: {
            type: DataTypes.UUID,
            allowNull: false,
        },
        shippingAddress: {
            type: DataTypes.TEXT,
            allowNull: false,
            get() {
                const raw = this.getDataValue("shippingAddress");
                try {
                    return raw ? JSON.parse(raw) : {};
                } catch {
                    return {};
                }
            },
            set(value) {
                this.setDataValue("shippingAddress", JSON.stringify(value || {}));
            },
        },
        paymentMethod: {
            type: DataTypes.ENUM(...PAYMENT_METHODS),
            allowNull: false,
            defaultValue: "UPI",
        },
        paymentStatus: {
            type: DataTypes.ENUM(...PAYMENT_STATUSES),
            allowNull: false,
            defaultValue: "PENDING",
        },
        paymentReference: {
            type: DataTypes.STRING(80),
            allowNull: true,
        },
        subtotal: {
            type: DataTypes.DECIMAL(12, 2),
            allowNull: false,
            defaultValue: 0,
            get() {
                return Number(this.getDataValue("subtotal") || 0);
            },
        },
        deliveryFee: {
            type: DataTypes.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0,
            get() {
                return Number(this.getDataValue("deliveryFee") || 0);
            },
        },
        totalAmount: {
            type: DataTypes.DECIMAL(12, 2),
            allowNull: false,
            defaultValue: 0,
            get() {
                return Number(this.getDataValue("totalAmount") || 0);
            },
        },
        orderStatus: {
            type: DataTypes.ENUM(...ORDER_STATUSES),
            allowNull: false,
            defaultValue: "ORDER_PLACED",
        },
        statusHistory: jsonArrayField("statusHistory"),
        trackingNote: {
            type: DataTypes.STRING(250),
            allowNull: true,
        },
        stockDeducted: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false,
        },
        deliveredAt: {
            type: DataTypes.DATE,
            allowNull: true,
            get() {
                return toIST(this.getDataValue("deliveredAt"));
            },
        },
        cancelledAt: {
            type: DataTypes.DATE,
            allowNull: true,
            get() {
                return toIST(this.getDataValue("cancelledAt"));
            },
        },
        is_deleted: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false,
        },
        createdAt: {
            type: DataTypes.DATE,
            get() {
                return toIST(this.getDataValue("createdAt"));
            },
        },
        updatedAt: {
            type: DataTypes.DATE,
            get() {
                return toIST(this.getDataValue("updatedAt"));
            },
        },
    },
    {
        tableName: "crop_orders",
        timestamps: true,
        indexes: [
            { unique: true, fields: ["orderNumber"] },
            { fields: ["checkoutGroupId"] },
            { fields: ["customerId"] },
            { fields: ["villagerId"] },
            { fields: ["orderStatus"] },
            { fields: ["createdAt"] },
        ],
    }
);

cropOrderModel.belongsTo(customerModel, { foreignKey: "customerId", as: "customer" });
cropOrderModel.belongsTo(userModel, { foreignKey: "villagerId", as: "villager" });

export default cropOrderModel;
