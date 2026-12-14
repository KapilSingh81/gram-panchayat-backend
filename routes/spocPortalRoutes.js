import express from "express";
import Auth from "../middleware/authMiddleware.js";
import {
    getSpocDashboard,
    getSpocVillages,
    getSpocVillagers,
} from "../controller/spocPortalController.js";

const spocPortalRouter = express.Router();

/**
 * @swagger
 * tags:
 *   name: SPOC Portal
 *   description: SPOC login dashboard, assigned villages, and village-wise villager dropdown/list APIs
 */

/**
 * @swagger
 * /api/spoc/dashboard:
 *   get:
 *     summary: Get SPOC dashboard KPIs (total, pending, completed, cancelled), per-service chart (open, close, cancel), and latest 5 issued services
 *     tags: [SPOC Portal]
 *     parameters:
 *       - { in: query, name: villageId, schema: { type: string, format: uuid }, description: Optional filter by one of SPOC's assigned villages }
 *       - { in: query, name: categoryId, schema: { type: string, format: uuid }, description: Optional filter by service/category }
 *       - { in: query, name: fromDate, schema: { type: string, format: date }, description: YYYY-MM-DD }
 *       - { in: query, name: toDate, schema: { type: string, format: date }, description: YYYY-MM-DD }
 *       - { in: query, name: spocId, schema: { type: string, format: uuid }, description: Admin only - inspect a specific SPOC's dashboard }
 *     responses:
 *       200: { description: SPOC dashboard data fetched successfully }
 *       400: { description: Invalid filter }
 *       403: { description: Unauthorized role or village outside SPOC scope }
 */
spocPortalRouter.get("/dashboard", Auth, getSpocDashboard);

/**
 * @swagger
 * /api/spoc/villages:
 *   get:
 *     summary: Get villages assigned to the logged-in SPOC (for villager add & service issue village dropdown)
 *     tags: [SPOC Portal]
 *     parameters:
 *       - { in: query, name: spocId, schema: { type: string, format: uuid }, description: Admin only - fetch villages for a specific SPOC }
 *     responses:
 *       200: { description: List of assigned villages }
 *       403: { description: Unauthorized role }
 */
spocPortalRouter.get("/villages", Auth, getSpocVillages);

/**
 * @swagger
 * /api/spoc/villagers:
 *   get:
 *     summary: Get villagers under the logged-in SPOC's assigned villages (optionally filtered by villageId & search)
 *     tags: [SPOC Portal]
 *     parameters:
 *       - { in: query, name: villageId, schema: { type: string, format: uuid } }
 *       - { in: query, name: spocId, schema: { type: string, format: uuid }, description: Admin only - filter villagers for a specific SPOC }
 *       - { in: query, name: status, schema: { type: boolean }, description: Defaults to true (active villagers) }
 *       - { in: query, name: search, schema: { type: string } }
 *     responses:
 *       200: { description: List of villagers in SPOC's villages }
 *       403: { description: Village outside SPOC scope }
 */
spocPortalRouter.get("/villagers", Auth, getSpocVillagers);

export default spocPortalRouter;
