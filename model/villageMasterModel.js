import { DataTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import { toIST } from "../utils/dateFormate.js";
import gramPanchayatModel from "./gramPanchayatModel.js";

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
    gramPanchayatId: {
        type: DataTypes.UUID,
        allowNull: false,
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
});

villageMasterModel.belongsTo(gramPanchayatModel, { foreignKey: "gramPanchayatId", as: "gramPanchayat" });
gramPanchayatModel.hasMany(villageMasterModel, { foreignKey: "gramPanchayatId", as: "villages" });

export default villageMasterModel;