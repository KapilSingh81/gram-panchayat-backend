import { DataTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import { toIST } from "../utils/dateFormate.js";
import cropOrderModel from "./cropOrderModel.js";
import cropProductModel from "./cropProductModel.js";

const cropOrderItemModel = dbConnect.define(
    "crop_order_items",
    {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true,
            allowNull: false,
        },
        orderId: {
            type: DataTypes.UUID,
            allowNull: false,
        },
        productId: {
            type: DataTypes.UUID,
            allowNull: false,
        },
        cropName: {
            type: DataTypes.STRING(150),
            allowNull: false,
        },
        variety: {
            type: DataTypes.STRING(120),
            allowNull: true,
        },
        productImage: {
            type: DataTypes.STRING(500),
            allowNull: true,
        },
        tierId: {
            type: DataTypes.STRING(80),
            allowNull: false,
        },
        tierLabel: {
            type: DataTypes.STRING(80),
            allowNull: false,
        },
        packQuantity: {
            type: DataTypes.DECIMAL(12, 3),
            allowNull: false,
            get() {
                return Number(this.getDataValue("packQuantity") || 0);
            },
        },
        packUnit: {
            type: DataTypes.STRING(20),
            allowNull: false,
        },
        stockDeductedInProductUnit: {
            type: DataTypes.DECIMAL(12, 3),
            allowNull: false,
            get() {
                return Number(this.getDataValue("stockDeductedInProductUnit") || 0);
            },
        },
        productStockUnit: {
            type: DataTypes.STRING(20),
            allowNull: false,
        },
        itemCount: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 1,
        },
        unitPrice: {
            type: DataTypes.DECIMAL(10, 2),
            allowNull: false,
            get() {
                return Number(this.getDataValue("unitPrice") || 0);
            },
        },
        lineTotal: {
            type: DataTypes.DECIMAL(12, 2),
            allowNull: false,
            get() {
                return Number(this.getDataValue("lineTotal") || 0);
            },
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
        tableName: "crop_order_items",
        timestamps: true,
        indexes: [{ fields: ["orderId"] }, { fields: ["productId"] }],
    }
);

cropOrderItemModel.belongsTo(cropOrderModel, { foreignKey: "orderId", as: "order" });
cropOrderModel.hasMany(cropOrderItemModel, { foreignKey: "orderId", as: "items" });
cropOrderItemModel.belongsTo(cropProductModel, { foreignKey: "productId", as: "product" });

export default cropOrderItemModel;
