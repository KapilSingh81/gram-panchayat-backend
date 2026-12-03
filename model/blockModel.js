import { DataTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import { toIST } from "../utils/dateFormate.js";
import districtModel from "./districtModel.js";

const blockModel = dbConnect.define("block_master", {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
        allowNull: false,
    },
    name: {
        type: DataTypes.STRING,
        allowNull: false,
    },
    districtId: {
        type: DataTypes.UUID,
        allowNull: false,
    },
    geojson: {
        type: DataTypes.JSONB,
        allowNull: true,
    },
    status: {
        type: DataTypes.BOOLEAN,
        defaultValue: true,
    },
    is_deleted: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
    },
    createdAt: {
        type: DataTypes.DATE,
        get() {
            return toIST(this.getDataValue('createdAt'));
        },
    },
    updatedAt: {
        type: DataTypes.DATE,
        get() {
            return toIST(this.getDataValue('updatedAt'));
        },
    },
},
{
    tableName: "block_master",
    timestamps: true,
    defaultScope: { attributes: { exclude: ["geojson"] } },
    scopes: { withGeojson: {} },
});

blockModel.belongsTo(districtModel, { foreignKey: "districtId", as: "district" });
districtModel.hasMany(blockModel, { foreignKey: "districtId", as: "blocks" });

export default blockModel;