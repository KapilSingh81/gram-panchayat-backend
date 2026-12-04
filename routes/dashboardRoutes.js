import express from 'express';
import { getDashboardOverview, getDashboardMap } from '../controller/dashboardController.js';
import Auth from '../middleware/authMiddleware.js';

const dashboardRouter = express.Router();

/**
 * @swagger
 * tags:
 *   name: Dashboard
 *   description: Portal dashboard overview, analytics, and drill-down map GeoJSON APIs
 */

/**
 * @swagger
 * /api/dashboard/overview:
 *   get:
 *     summary: Get portal dashboard overview (KPIs, users, village stats, breakdown, and active map GeoJSON)
 *     tags: [Dashboard]
 *     parameters:
 *       - in: query
 *         name: countryId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: stateId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: districtId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: subDistrictId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: blockId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: gramPanchayatId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: villageId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: includeMap
 *         description: Set to false to omit map GeoJSON from the overview response (defaults to true)
 *         schema: { type: boolean, default: true }
 *     responses:
 *       200:
 *         description: Dashboard overview data with counts, demographics, breakdown, recent users, and map GeoJSON
 *       400:
 *         description: Invalid filter UUID
 */
dashboardRouter.get('/', Auth, getDashboardOverview);
dashboardRouter.get('/overview', Auth, getDashboardOverview);

/**
 * @swagger
 * /api/dashboard/map:
 *   get:
 *     summary: Get GeoJSON FeatureCollection(s) for state, district, subdistrict, block, or village map layers
 *     tags: [Dashboard]
 *     parameters:
 *       - in: query
 *         name: level
 *         description: Map layer to return (auto-detected from filters if omitted; 'all' returns available layers for the selected scope)
 *         schema:
 *           type: string
 *           enum: [state, district, subdistrict, block, village, all]
 *       - in: query
 *         name: countryId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: stateId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: districtId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: subDistrictId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: blockId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: gramPanchayatId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: villageId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: limit
 *         description: Optional limit (for unfiltered village queries, capped at 5000, default 1000)
 *         schema: { type: integer, minimum: 1 }
 *     responses:
 *       200:
 *         description: GeoJSON FeatureCollection(s) with properties and geometries
 *       400:
 *         description: Invalid filter or level
 */
dashboardRouter.get('/map', Auth, getDashboardMap);

export default dashboardRouter;
