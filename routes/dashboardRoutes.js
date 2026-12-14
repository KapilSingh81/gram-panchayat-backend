import express from 'express';
import { getDashboardOverview, getDashboardMap } from '../controller/dashboardController.js';
import { getSpocDashboard } from '../controller/spocPortalController.js';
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
/**
 * @swagger
 * /api/dashboard:
 *   get:
 *     summary: Get portal dashboard overview (alias for /api/dashboard/overview)
 *     tags: [Dashboard]
 *     parameters:
 *       - { in: query, name: countryId, schema: { type: string, format: uuid } }
 *       - { in: query, name: stateId, schema: { type: string, format: uuid } }
 *       - { in: query, name: districtId, schema: { type: string, format: uuid } }
 *       - { in: query, name: subDistrictId, schema: { type: string, format: uuid } }
 *       - { in: query, name: blockId, schema: { type: string, format: uuid } }
 *       - { in: query, name: gramPanchayatId, schema: { type: string, format: uuid } }
 *       - { in: query, name: villageId, schema: { type: string, format: uuid } }
 *       - { in: query, name: includeMap, schema: { type: boolean, default: true }, description: Set to false to omit map GeoJSON from the overview response }
 *     responses:
 *       200: { description: Dashboard overview data with counts, demographics, breakdown, recent users, and map GeoJSON }
 *       400: { description: Invalid filter UUID }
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

/**
 * @swagger
 * /api/dashboard/spoc:
 *   get:
 *     summary: Get SPOC dashboard KPIs (total, pending, completed, cancelled), per-service chart (open, close, cancel), and latest 5 issued services
 *     tags: [Dashboard]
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
dashboardRouter.get('/spoc', Auth, getSpocDashboard);

export default dashboardRouter;
