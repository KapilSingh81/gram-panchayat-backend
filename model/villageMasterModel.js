import { DataTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import { toIST } from "../utils/dateFormate.js";
import blockModel from "./blockModel.js";
import gramPanchayatModel from "./gramPanchayatModel.js";
import { jsonArrayField } from "../utils/helper.js";

const villageMasterModel = dbConnect.define("village_master", {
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
    village_code: {
        type: DataTypes.STRING,
        allowNull: true,
    },
    blockId: {
        type: DataTypes.UUID,
        allowNull: true,
    },
    gramPanchayatId: {
        type: DataTypes.UUID,
        allowNull: true,
    },
    femalePopulation: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
    },
    malePopulation: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
    },
    area: {
        type: DataTypes.DOUBLE,
        allowNull: false,
        defaultValue: 0,
    },
    totalHospital: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
    },
    totalSchool: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
    },
    primarySchool: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
    },
    secondarySchool: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
    },
    totalRoads: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
    },
    totalShops: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
    },
    crops: jsonArrayField("crops"),         
    diseases: jsonArrayField("diseases"),   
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
    tableName: "village_master",
    timestamps: true,
    defaultScope: { attributes: { exclude: ["geojson"] } },
    scopes: { withGeojson: {} },
    validate: {
        requireBlockOrGramPanchayat() {
            if (!this.blockId && !this.gramPanchayatId) {
                throw new Error("Either blockId or gramPanchayatId is required");
            }
        },
    },
});

villageMasterModel.belongsTo(blockModel, { foreignKey: "blockId", as: "block" });
blockModel.hasMany(villageMasterModel, { foreignKey: "blockId", as: "villages" });

villageMasterModel.belongsTo(gramPanchayatModel, { foreignKey: "gramPanchayatId", as: "gramPanchayat" });
gramPanchayatModel.hasMany(villageMasterModel, { foreignKey: "gramPanchayatId", as: "villages" });

export default villageMasterModel;