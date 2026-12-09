import express from "express";
import Auth from "../middleware/authMiddleware.js";
import { uploadCropImages } from "../middleware/uploadMiddleware.js";
import {
    createCropProduct,
    deleteCropProduct,
    getMyCropProduct,
    getVillagerDashboard,
    getVillagerOrder,
    listMyCropProducts,
    listVillagerOrders,
    updateCropProduct,
    updateCropStock,
    updateVillagerOrderStatus,
} from "../controller/villagerPortalController.js";
import {
    createVillagerField,
    deleteVillagerField,
    getVillagerField,
    listVillagerFields,
    updateVillagerField,
} from "../controller/villagerFieldController.js";
import {
    createFamilyMember,
    deleteFamilyMember,
    listFamilyMembers,
    updateFamilyMember,
} from "../controller/villagerFamilyController.js";

const villagerPortalRouter = express.Router();

/**
 * @swagger
 * tags:
 *   name: Villager Portal
 *   description: Farmer/Villager dashboard, crop stock listings, and incoming order management APIs
 */

villagerPortalRouter.get("/dashboard", Auth, getVillagerDashboard);
villagerPortalRouter.get("/products", Auth, listMyCropProducts);
villagerPortalRouter.get("/products/:id", Auth, getMyCropProduct);
villagerPortalRouter.post("/products", Auth, uploadCropImages, createCropProduct);
villagerPortalRouter.put("/products/:id", Auth, uploadCropImages, updateCropProduct);
villagerPortalRouter.patch("/products/:id/stock", Auth, updateCropStock);
villagerPortalRouter.delete("/products/:id", Auth, deleteCropProduct);

villagerPortalRouter.get("/orders", Auth, listVillagerOrders);
villagerPortalRouter.get("/orders/:id", Auth, getVillagerOrder);
villagerPortalRouter.patch("/orders/:id/status", Auth, updateVillagerOrderStatus);

villagerPortalRouter.get("/fields", Auth, listVillagerFields);
villagerPortalRouter.get("/fields/:id", Auth, getVillagerField);
villagerPortalRouter.post("/fields", Auth, createVillagerField);
villagerPortalRouter.put("/fields/:id", Auth, updateVillagerField);
villagerPortalRouter.delete("/fields/:id", Auth, deleteVillagerField);

villagerPortalRouter.get("/family-members", Auth, listFamilyMembers);
villagerPortalRouter.post("/family-members", Auth, createFamilyMember);
villagerPortalRouter.put("/family-members/:id", Auth, updateFamilyMember);
villagerPortalRouter.delete("/family-members/:id", Auth, deleteFamilyMember);

export default villagerPortalRouter;
