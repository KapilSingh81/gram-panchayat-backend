import express from 'express';
import { getCountryData, createCountry, updateCountry, deleteCountry } from '../controller/countryController.js';
import Auth from '../middleware/authMiddleware.js';

const countryRouter = express.Router();

/**
 * @swagger
 * tags:
 *   name: Country
 *   description: Country master APIs
 */

/**
 * @swagger
 * /api/country/create:
 *   post:
 *     summary: Create a country
 *     tags: [Country]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, countryCode]
 *             properties:
 *               name:
 *                 type: string
 *                 example: India
 *               countryCode:
 *                 type: string
 *                 description: 2-letter ISO code
 *                 example: IN
 *               status:
 *                 type: boolean
 *                 example: true
 *     responses:
 *       201:
 *         description: Country created successfully
 *       400:
 *         description: Validation error or country already exists
 */
countryRouter.post('/create', Auth, createCountry);

/**
 * @swagger
 * /api/country/list:
 *   get:
 *     summary: Get all countries
 *     tags: [Country]
 *     responses:
 *       200:
 *         description: List of countries
 */
countryRouter.get('/list', Auth, getCountryData);

/**
 * @swagger
 * /api/country/update/{id}:
 *   put:
 *     summary: Update a country
 *     tags: [Country]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name]
 *             properties:
 *               name:
 *                 type: string
 *                 example: India
 *               countryCode:
 *                 type: string
 *                 description: 2-letter ISO code
 *                 example: IN
 *               status:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Country updated successfully
 *       400:
 *         description: Validation error or duplicate name/code
 *       404:
 *         description: Country not found
 */
countryRouter.put('/update/:id', Auth, updateCountry);

/**
 * @swagger
 * /api/country/delete/{id}:
 *   delete:
 *     summary: Delete a country (soft delete)
 *     tags: [Country]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Country deleted successfully
 *       404:
 *         description: Country not found
 */
countryRouter.delete('/delete/:id', Auth, deleteCountry);

export default countryRouter;