import { DataTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import { toIST } from "../utils/dateFormate.js";
import userModel from "./userModel.js";
import { categoryModel } from "./categoryModel.js";
import villageMasterModel from "./villageMasterModel.js";
import gramPanchayatModel from "./gramPanchayatModel.js";
import blockModel from "./blockModel.js";
import subDistrictModel from "./subDistrictModel.js";
import districtModel from "./districtModel.js";
import stateModel from "./stateModel.js";

export const SERVICE_ISSUE_STATUSES = ["PENDING", "COMPLETED", "CANCELLED"];

const serviceIssueModel = dbConnect.define("service_issues", {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
        allowNull: false,
    },
    issueNumber: {
        type: DataTypes.STRING(50),
        allowNull: false,
    },
    spocId: {
        type: DataTypes.UUID,
        allowNull: false,
    },
    villagerId: {
        type: DataTypes.UUID,
        allowNull: false,
    },
    categoryId: {
        type: DataTypes.UUID,
        allowNull: false,
    },
    stateId: { type: DataTypes.UUID, allowNull: true },
    districtId: { type: DataTypes.UUID, allowNull: true },
    subDistrictId: { type: DataTypes.UUID, allowNull: true },
    blockId: { type: DataTypes.UUID, allowNull: true },
    gramPanchayatId: { type: DataTypes.UUID, allowNull: true },
    villageId: {
        type: DataTypes.UUID,
        allowNull: false,
    },
    remarks: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    status: {
        type: DataTypes.ENUM(...SERVICE_ISSUE_STATUSES),
        allowNull: false,
        defaultValue: "PENDING",
    },
    statusRemarks: {
        type: DataTypes.TEXT,
        allowNull: true,
    },
    completedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        get() {
            return toIST(this.getDataValue("completedAt"));
        },
    },
    cancelledAt: {
        type: DataTypes.DATE,
        allowNull: true,
        get() {
            return toIST(this.getDataValue("cancelledAt"));
        },
    },
    updatedBy: {
        type: DataTypes.UUID,
        allowNull: true,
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
}, {
    tableName: "service_issues",
    timestamps: true,
    indexes: [
        { unique: true, fields: ["issueNumber"] },
        { fields: ["spocId"] },
        { fields: ["villagerId"] },
        { fields: ["categoryId"] },
        { fields: ["villageId"] },
        { fields: ["status"] },
        { fields: ["createdAt"] },
    ],
});

serviceIssueModel.belongsTo(userModel, { foreignKey: "spocId", as: "spoc" });
serviceIssueModel.belongsTo(userModel, { foreignKey: "villagerId", as: "villager" });
serviceIssueModel.belongsTo(userModel, { foreignKey: "updatedBy", as: "updater" });
serviceIssueModel.belongsTo(categoryModel, { foreignKey: "categoryId", as: "category" });
serviceIssueModel.belongsTo(stateModel, { foreignKey: "stateId", as: "state" });
serviceIssueModel.belongsTo(districtModel, { foreignKey: "districtId", as: "district" });
serviceIssueModel.belongsTo(subDistrictModel, { foreignKey: "subDistrictId", as: "subDistrict" });
serviceIssueModel.belongsTo(blockModel, { foreignKey: "blockId", as: "block" });
serviceIssueModel.belongsTo(gramPanchayatModel, { foreignKey: "gramPanchayatId", as: "gramPanchayat" });
serviceIssueModel.belongsTo(villageMasterModel, { foreignKey: "villageId", as: "village" });

export default serviceIssueModel;
