import express from "express";
import Auth from "../middleware/authMiddleware.js";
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
 *   description: Farmer/Villager dashboard, crop stock listings, incoming orders, field geofences, and family member management APIs
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     CropProductFields:
 *       type: object
 *       properties:
 *         villagerId: { type: string, format: uuid, description: Required when Admin creates a crop product }
 *         cropName: { type: string, example: Organic Basmati Rice }
 *         cropCategory:
 *           type: string
 *           enum: [GRAINS, VEGETABLES, FRUITS, PULSES, SPICES, OILSEEDS, DAIRY, ORGANIC_FERTILIZER, OTHER]
 *           default: GRAINS
 *         variety: { type: string, example: Pusa 1121 }
 *         description: { type: string, example: Freshly harvested long-grain basmati rice }
 *         qualityGrade: { type: string, enum: [PREMIUM, GRADE_A, STANDARD], default: GRADE_A }
 *         isOrganic: { type: boolean, default: false }
 *         harvestDate: { type: string, format: date, example: "2026-11-15" }
 *         stockQuantity: { type: number, minimum: 0, example: 250 }
 *         stockUnit:
 *           type: string
 *           enum: [KG, G, QUINTAL, TON, LITER, ML, PIECE, DOZEN, BUNCH]
 *           default: KG
 *         basePricePerUnit: { type: number, description: Optional; auto-calculated from first price tier if omitted }
 *         priceTiers:
 *           type: array
 *           description: 'Pack/price tiers array (JSON string also accepted), e.g. [{"quantity":5,"unit":"KG","price":450,"mrp":500,"label":"5 kg Pack"}]'
 *           items:
 *             type: object
 *             required: [quantity, price]
 *             properties:
 *               id: { type: string }
 *               label: { type: string, example: "5 kg Pack" }
 *               quantity: { type: number, example: 5 }
 *               unit: { type: string, enum: [KG, G, QUINTAL, TON, LITER, ML, PIECE, DOZEN, BUNCH], example: KG }
 *               price: { type: number, example: 450 }
 *               mrp: { type: number, nullable: true, example: 500 }
 *         shelfLifeDays: { type: integer, minimum: 1, example: 180 }
 *         minOrderNote: { type: string, example: Minimum 5 kg pack }
 *         isActive: { type: boolean, default: true }
 *         images:
 *           type: array
 *           description: Up to 5 crop images as Base64 data URIs (jpg, jpeg, png, webp)
 *           items: { type: string }
 *     VillagerFieldFields:
 *       type: object
 *       properties:
 *         villagerId: { type: string, format: uuid, description: Required when Admin creates a field geofence }
 *         plot_no: { type: string, example: "104/2" }
 *         khata_no: { type: string, example: "58" }
 *         area_hectare: { type: number, minimum: 0.0001, example: 1.25 }
 *         owner_name: { type: string, example: Ramesh Kumar }
 *         guardian_name: { type: string, example: Suresh Kumar }
 *         residence: { type: string, example: "Ward 3, Rampur" }
 *         geojson:
 *           type: object
 *           description: GeoJSON Polygon, MultiPolygon, Feature, FeatureCollection, or coordinate array
 *           example:
 *             type: Polygon
 *             coordinates: [[[77.209, 28.6139], [77.21, 28.6139], [77.21, 28.6149], [77.209, 28.6139]]]
 *         isActive: { type: boolean, default: true }
 *     VillagerFamilyMemberFields:
 *       type: object
 *       properties:
 *         villagerId: { type: string, format: uuid, description: Required when Admin adds a family member }
 *         name: { type: string, example: Sita Devi }
 *         relation: { type: string, example: Spouse }
 *         age: { type: integer, minimum: 0, maximum: 130, example: 38 }
 *         gender: { type: string, enum: [MALE, FEMALE, OTHER] }
 *         isInVillage: { type: boolean, default: true }
 *         residingStatus: { type: string, enum: [IN_VILLAGE, OUT_OF_VILLAGE] }
 *         currentLocation: { type: string, example: Delhi }
 *         occupation: { type: string, example: Farming }
 *         education: { type: string, example: Graduate }
 *         phoneNumber: { type: string, description: 10 digits, example: "9876543210" }
 *         notes: { type: string }
 */

/**
 * @swagger
 * /api/villager-portal/dashboard:
 *   get:
 *     summary: Get villager portal dashboard KPIs, order status breakdown, top crops, low stock alerts, and recent orders
 *     tags: [Villager Portal]
 *     parameters:
 *       - { in: query, name: villagerId, schema: { type: string, format: uuid }, description: Admin only - inspect a specific villager's dashboard }
 *     responses:
 *       200: { description: Villager dashboard fetched successfully }
 *       400: { description: Invalid villagerId }
 *       403: { description: Only Villagers or Admin can access the Villager dashboard }
 *       404: { description: Villager not found }
 */
villagerPortalRouter.get("/dashboard", Auth, getVillagerDashboard);

/**
 * @swagger
 * /api/villager-portal/products:
 *   get:
 *     summary: List crop products for the logged-in villager (or filtered by villagerId for Admin)
 *     tags: [Villager Portal]
 *     parameters:
 *       - { in: query, name: villagerId, schema: { type: string, format: uuid }, description: Admin only - filter by villager }
 *       - { in: query, name: cropCategory, schema: { type: string, enum: [GRAINS, VEGETABLES, FRUITS, PULSES, SPICES, OILSEEDS, DAIRY, ORGANIC_FERTILIZER, OTHER] } }
 *       - { in: query, name: isActive, schema: { type: boolean } }
 *       - { in: query, name: search, schema: { type: string }, description: "Search by cropName, variety, or description" }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 }, description: Page number }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 200 }, description: Items per page }
 *     responses:
 *       200: { description: Crop products fetched successfully }
 *       400: { description: Invalid filter or villagerId }
 *       403: { description: Only Villagers or Admin can access crop products }
 *       404: { description: Villager not found }
 */
villagerPortalRouter.get("/products", Auth, listMyCropProducts);

/**
 * @swagger
 * /api/villager-portal/products/{id}:
 *   get:
 *     summary: Get a single crop product by ID
 *     tags: [Villager Portal]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Crop product fetched successfully }
 *       400: { description: Invalid product ID }
 *       403: { description: Access denied }
 *       404: { description: Crop product not found }
 */
villagerPortalRouter.get("/products/:id", Auth, getMyCropProduct);

/**
 * @swagger
 * /api/villager-portal/products:
 *   post:
 *     summary: Create a new crop product listing with price tiers and optional images
 *     tags: [Villager Portal]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             allOf:
 *               - $ref: '#/components/schemas/CropProductFields'
 *               - type: object
 *                 required: [cropName, stockQuantity, priceTiers]
 *     responses:
 *       201: { description: Crop product added to marketplace successfully }
 *       400: { description: Validation error or invalid file }
 *       403: { description: Only Villagers or Admin can add crops }
 *       404: { description: Villager not found }
 */
villagerPortalRouter.post("/products", Auth, createCropProduct);

/**
 * @swagger
 * /api/villager-portal/products/{id}:
 *   put:
 *     summary: Update a crop product listing, price tiers, and images
 *     tags: [Villager Portal]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             allOf:
 *               - $ref: '#/components/schemas/CropProductFields'
 *               - type: object
 *                 properties:
 *                   existingImages:
 *                     type: array
 *                     items: { type: string }
 *                     description: Array of existing Base64 data URIs (or stored paths) to retain
 *     responses:
 *       200: { description: Crop product updated successfully }
 *       400: { description: Validation error or invalid product ID }
 *       403: { description: Access denied }
 *       404: { description: Crop product not found }
 */
villagerPortalRouter.put("/products/:id", Auth, updateCropProduct);

/**
 * @swagger
 * /api/villager-portal/products/{id}/stock:
 *   patch:
 *     summary: Update crop stock quantity and active status
 *     tags: [Villager Portal]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               stockQuantity: { type: number, minimum: 0, example: 120 }
 *               isActive: { type: boolean, example: true }
 *     responses:
 *       200: { description: Stock updated successfully }
 *       400: { description: Invalid product ID or stockQuantity }
 *       403: { description: Access denied }
 *       404: { description: Crop product not found }
 */
villagerPortalRouter.patch("/products/:id/stock", Auth, updateCropStock);

/**
 * @swagger
 * /api/villager-portal/products/{id}:
 *   delete:
 *     summary: Soft delete a crop product listing
 *     tags: [Villager Portal]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Crop product deleted successfully }
 *       400: { description: Invalid product ID }
 *       403: { description: Access denied }
 *       404: { description: Crop product not found }
 */
villagerPortalRouter.delete("/products/:id", Auth, deleteCropProduct);

/**
 * @swagger
 * /api/villager-portal/orders:
 *   get:
 *     summary: List incoming crop orders for the logged-in villager (or filtered by villagerId for Admin)
 *     tags: [Villager Portal]
 *     parameters:
 *       - { in: query, name: villagerId, schema: { type: string, format: uuid }, description: Admin only - filter by villager }
 *       - { in: query, name: orderStatus, schema: { type: string, enum: [PAYMENT_PENDING, ORDER_PLACED, CONFIRMED, PACKED, SHIPPED, OUT_FOR_DELIVERY, DELIVERED, CANCELLED] } }
 *       - { in: query, name: search, schema: { type: string }, description: Search by orderNumber or shippingAddress }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 }, description: Page number }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 200 }, description: Items per page }
 *     responses:
 *       200: { description: Orders fetched successfully }
 *       400: { description: Invalid filter or villagerId }
 *       403: { description: Only Villagers or Admin can view villager orders }
 *       404: { description: Villager not found }
 */
villagerPortalRouter.get("/orders", Auth, listVillagerOrders);

/**
 * @swagger
 * /api/villager-portal/orders/{id}:
 *   get:
 *     summary: Get a single villager order by ID
 *     tags: [Villager Portal]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Order fetched successfully }
 *       400: { description: Invalid order ID }
 *       403: { description: Access denied }
 *       404: { description: Order not found }
 */
villagerPortalRouter.get("/orders/:id", Auth, getVillagerOrder);

/**
 * @swagger
 * /api/villager-portal/orders/{id}/status:
 *   patch:
 *     summary: Update status of an incoming villager order
 *     tags: [Villager Portal]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [orderStatus]
 *             properties:
 *               orderStatus:
 *                 type: string
 *                 enum: [CONFIRMED, PACKED, SHIPPED, OUT_FOR_DELIVERY, DELIVERED, CANCELLED]
 *               note: { type: string, example: Order packed and ready for dispatch }
 *               trackingNote: { type: string, example: Dispatched via village courier }
 *     responses:
 *       200: { description: Order status updated successfully }
 *       400: { description: "Invalid order ID, invalid status, or disallowed status transition" }
 *       403: { description: Only Villagers or Admin can update order status }
 *       404: { description: Order not found }
 */
villagerPortalRouter.patch("/orders/:id/status", Auth, updateVillagerOrderStatus);

/**
 * @swagger
 * /api/villager-portal/fields:
 *   get:
 *     summary: List villager field geofences along with GeoJSON FeatureCollection and village boundary
 *     tags: [Villager Portal]
 *     parameters:
 *       - { in: query, name: villagerId, schema: { type: string, format: uuid }, description: Admin only - filter by villager }
 *       - { in: query, name: search, schema: { type: string }, description: "Search by plot_no, khata_no, owner_name, guardian_name, or residence" }
 *     responses:
 *       200: { description: Field geofences fetched successfully }
 *       400: { description: Invalid villagerId }
 *       403: { description: Only Villagers or Admin can view field geofences }
 *       404: { description: Villager not found }
 */
villagerPortalRouter.get("/fields", Auth, listVillagerFields);

/**
 * @swagger
 * /api/villager-portal/fields/{id}:
 *   get:
 *     summary: Get a single field geofence by ID
 *     tags: [Villager Portal]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Field geofence fetched successfully }
 *       400: { description: Invalid field ID }
 *       403: { description: Access denied }
 *       404: { description: Field geofence not found }
 */
villagerPortalRouter.get("/fields/:id", Auth, getVillagerField);

/**
 * @swagger
 * /api/villager-portal/fields:
 *   post:
 *     summary: Create a new villager field geofence
 *     tags: [Villager Portal]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             allOf:
 *               - $ref: '#/components/schemas/VillagerFieldFields'
 *               - type: object
 *                 required: [plot_no, khata_no, area_hectare, owner_name, guardian_name, residence, geojson]
 *     responses:
 *       201: { description: Field geofence created successfully }
 *       400: { description: Validation error or invalid GeoJSON }
 *       403: { description: Only Villagers or Admin can create field geofences }
 *       404: { description: Villager not found }
 */
villagerPortalRouter.post("/fields", Auth, createVillagerField);

/**
 * @swagger
 * /api/villager-portal/fields/{id}:
 *   put:
 *     summary: Update a villager field geofence
 *     tags: [Villager Portal]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/VillagerFieldFields'
 *     responses:
 *       200: { description: Field geofence updated successfully }
 *       400: { description: Validation error or invalid field ID }
 *       403: { description: Access denied }
 *       404: { description: Field geofence not found }
 */
villagerPortalRouter.put("/fields/:id", Auth, updateVillagerField);

/**
 * @swagger
 * /api/villager-portal/fields/{id}:
 *   delete:
 *     summary: Soft delete a villager field geofence
 *     tags: [Villager Portal]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Field geofence deleted successfully }
 *       400: { description: Invalid field ID }
 *       403: { description: Access denied }
 *       404: { description: Field geofence not found }
 */
villagerPortalRouter.delete("/fields/:id", Auth, deleteVillagerField);

/**
 * @swagger
 * /api/villager-portal/family-members:
 *   get:
 *     summary: List family members for a villager (Villager, SPOC for assigned villages, or Admin)
 *     tags: [Villager Portal]
 *     parameters:
 *       - { in: query, name: villagerId, schema: { type: string, format: uuid }, description: Required for SPOC; optional filter for Admin }
 *       - { in: query, name: residingStatus, schema: { type: string, enum: [IN_VILLAGE, OUT_OF_VILLAGE] } }
 *       - { in: query, name: isInVillage, schema: { type: boolean } }
 *       - { in: query, name: search, schema: { type: string }, description: "Search by name, relation, occupation, or currentLocation" }
 *     responses:
 *       200: { description: Family members fetched successfully }
 *       400: { description: Invalid filter or missing villagerId }
 *       403: { description: Access denied }
 *       404: { description: Villager not found }
 */
villagerPortalRouter.get("/family-members", Auth, listFamilyMembers);

/**
 * @swagger
 * /api/villager-portal/family-members:
 *   post:
 *     summary: Add a family member for a villager
 *     tags: [Villager Portal]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             allOf:
 *               - $ref: '#/components/schemas/VillagerFamilyMemberFields'
 *               - type: object
 *                 required: [name, relation, age]
 *     responses:
 *       201: { description: Family member added successfully }
 *       400: { description: Validation error }
 *       403: { description: Only Villagers or Admin can add family members }
 *       404: { description: Villager not found }
 */
villagerPortalRouter.post("/family-members", Auth, createFamilyMember);

/**
 * @swagger
 * /api/villager-portal/family-members/{id}:
 *   put:
 *     summary: Update a family member record
 *     tags: [Villager Portal]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/VillagerFamilyMemberFields'
 *     responses:
 *       200: { description: Family member updated successfully }
 *       400: { description: Validation error or invalid family member ID }
 *       403: { description: Access denied }
 *       404: { description: Family member not found }
 */
villagerPortalRouter.put("/family-members/:id", Auth, updateFamilyMember);

/**
 * @swagger
 * /api/villager-portal/family-members/{id}:
 *   delete:
 *     summary: Soft delete a family member record
 *     tags: [Villager Portal]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Family member removed successfully }
 *       400: { description: Invalid family member ID }
 *       403: { description: Access denied }
 *       404: { description: Family member not found }
 */
villagerPortalRouter.delete("/family-members/:id", Auth, deleteFamilyMember);

export default villagerPortalRouter;
