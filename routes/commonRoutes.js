import express from 'express';
import {
    getCountryDdl,
    getStateDdl,
    getDistrictDdl,
    getSubDistrictDdl,
    getBlockDdl,
    getGramPanchayatDdl,
    getVillageDdl,
    getRoleDdl,
    getCategoryDdl,
} from '../controller/commonController.js';
import Auth from '../middleware/authMiddleware.js';

const commonRouter = express.Router();

/**
 * @swagger
 * tags:
 *   name: Common
 *   description: Common dropdown list (DDL) APIs
 */

/**
 * @swagger
 * /api/common/country-ddl:
 *   get:
 *     summary: Get active countries dropdown list
 *     tags: [Common]
 *     responses:
 *       200:
 *         description: Country dropdown list
 */
commonRouter.get('/country-ddl', Auth, getCountryDdl);

/**
 * @swagger
 * /api/common/state-ddl:
 *   get:
 *     summary: Get active states dropdown list (defaults to countryId 44fc35db-1a9c-4687-ab6d-f1bcc34b8e54)
 *     tags: [Common]
 *     parameters:
 *       - in: query
 *         name: countryId
 *         schema:
 *           type: string
 *           format: uuid
 *           default: 44fc35db-1a9c-4687-ab6d-f1bcc34b8e54
 *     responses:
 *       200:
 *         description: State dropdown list
 *       400:
 *         description: Invalid country id
 */
commonRouter.get('/state-ddl', Auth, getStateDdl);

/**
 * @swagger
 * /api/common/district-ddl:
 *   get:
 *     summary: Get active districts dropdown list (optionally filtered by stateId)
 *     tags: [Common]
 *     parameters:
 *       - in: query
 *         name: stateId
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: District dropdown list
 *       400:
 *         description: Invalid state id
 */
commonRouter.get('/district-ddl', Auth, getDistrictDdl);

/**
 * @swagger
 * /api/common/sub-district-ddl:
 *   get:
 *     summary: Get active sub-districts dropdown list (optionally filtered by districtId)
 *     tags: [Common]
 *     parameters:
 *       - in: query
 *         name: districtId
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Sub-district dropdown list
 *       400:
 *         description: Invalid district id
 */
commonRouter.get('/sub-district-ddl', Auth, getSubDistrictDdl);

/**
 * @swagger
 * /api/common/block-ddl:
 *   get:
 *     summary: Get active blocks dropdown list (optionally filtered by subDistrictId)
 *     tags: [Common]
 *     parameters:
 *       - in: query
 *         name: subDistrictId
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Block dropdown list
 *       400:
 *         description: Invalid sub-district id
 */
commonRouter.get('/block-ddl', Auth, getBlockDdl);

/**
 * @swagger
 * /api/common/gram-panchayat-ddl:
 *   get:
 *     summary: Get active gram panchayats dropdown list (optionally filtered by blockId)
 *     tags: [Common]
 *     parameters:
 *       - in: query
 *         name: blockId
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Gram panchayat dropdown list
 *       400:
 *         description: Invalid block id
 */
commonRouter.get('/gram-panchayat-ddl', Auth, getGramPanchayatDdl);

/**
 * @swagger
 * /api/common/village-ddl:
 *   get:
 *     summary: Get active villages dropdown list (optionally filtered by blockId or gramPanchayatId)
 *     tags: [Common]
 *     parameters:
 *       - in: query
 *         name: blockId
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: gramPanchayatId
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Village dropdown list
 *       400:
 *         description: Invalid block or gram panchayat id
 */
commonRouter.get('/village-ddl', Auth, getVillageDdl);

/**
 * @swagger
 * /api/common/role-ddl:
 *   get:
 *     summary: Get active roles dropdown list
 *     tags: [Common]
 *     responses:
 *       200:
 *         description: Role dropdown list
 */
commonRouter.get('/role-ddl', Auth, getRoleDdl);

/**
 * @swagger
 * /api/common/category-ddl:
 *   get:
 *     summary: Get active services/categories dropdown list
 *     tags: [Common]
 *     responses:
 *       200:
 *         description: Category/Service dropdown list
 */
commonRouter.get('/category-ddl', Auth, getCategoryDdl);

export default commonRouter;
