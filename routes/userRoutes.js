import express from 'express';
import {
    createAdmin, createSpoc, createStakeholder, createVillager,
    updateAdmin, updateSpoc, updateStakeholder, updateVillager,
    getUserByRole, deleteUserByRole,
    listUsers,
    createAnyUser, updateAnyUser, deleteAnyUser,
    getMyProfile, updateMyProfile,
} from '../controller/userController.js';
import Auth from '../middleware/authMiddleware.js';

const userRouter = express.Router();

/**
 * @swagger
 * tags:
 *   name: User
 *   description: User master APIs (Admin, SPOC, Stakeholder, Villager)
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     AdminFields:
 *       type: object
 *       properties:
 *         fullName: { type: string, example: Super Admin }
 *         email: { type: string, format: email, example: admin@example.com }
 *         username: { type: string, example: admin }
 *         password: { type: string, minLength: 8, description: Optional on update }
 *         confirmPassword: { type: string }
 *         phoneNumber: { type: string, description: 10 digits, example: "9876543210" }
 *         organization: { type: string }
 *         designation: { type: string }
 *         photograph: { type: string, description: Base64 data URI (image/jpeg, image/png, image/webp) }
 *         removePhotograph: { type: boolean, description: Set true on update to clear photograph }
 *         status: { type: boolean, example: true }
 *     SpocFields:
 *       type: object
 *       properties:
 *         fullName: { type: string, example: Ramesh Patel }
 *         email: { type: string, format: email }
 *         username: { type: string }
 *         password: { type: string, minLength: 8, description: Optional on update }
 *         confirmPassword: { type: string }
 *         phoneNumber: { type: string, example: "9876543210" }
 *         spocType: { type: string, enum: [SINGLE, MULTIPLE] }
 *         stateId: { type: string, format: uuid }
 *         districtId: { type: string, format: uuid }
 *         subDistrictId: { type: string, format: uuid }
 *         blockId: { type: string, format: uuid }
 *         gramPanchayatId: { type: string, format: uuid }
 *         villageIds:
 *           type: array
 *           description: Exactly one id for SINGLE, one or more for MULTIPLE. Must belong to gramPanchayatId (or blockId).
 *           items: { type: string, format: uuid }
 *         photograph: { type: string, description: Base64 data URI (image/jpeg, image/png, image/webp) }
 *         removePhotograph: { type: boolean, description: Set true on update to clear photograph }
 *         status: { type: boolean }
 *     StakeholderFields:
 *       type: object
 *       properties:
 *         fullName: { type: string }
 *         email: { type: string, format: email }
 *         username: { type: string }
 *         password: { type: string, minLength: 8, description: Optional on update }
 *         confirmPassword: { type: string }
 *         phoneNumber: { type: string }
 *         organization: { type: string, example: ABC Foundation }
 *         designation: { type: string, example: Program Manager }
 *         stateId: { type: string, format: uuid, description: Area of interest (optional) }
 *         districtId: { type: string, format: uuid, description: Area of interest (optional) }
 *         photograph: { type: string, description: Base64 data URI (image/jpeg, image/png, image/webp) }
 *         removePhotograph: { type: boolean, description: Set true on update to clear photograph }
 *         status: { type: boolean }
 *     VillagerFields:
 *       type: object
 *       properties:
 *         villagerIdFormat: { type: string, enum: [AUTO, MANUAL], default: AUTO }
 *         villagerCode: { type: string, description: Required only when villagerIdFormat is MANUAL }
 *         firstName: { type: string }
 *         lastName: { type: string }
 *         fatherHusbandName: { type: string }
 *         gender: { type: string, enum: [MALE, FEMALE, OTHER] }
 *         dateOfBirth: { type: string, format: date, description: Age is calculated from this }
 *         age: { type: integer, description: Used only when dateOfBirth is not sent }
 *         religion: { type: string }
 *         category: { type: string }
 *         caste: { type: string }
 *         aadharNumber: { type: string, description: 12 digits }
 *         voterId: { type: string }
 *         phoneNumber: { type: string, description: 10 digits }
 *         email: { type: string, format: email }
 *         address: { type: string }
 *         khasraNumber: { type: string }
 *         photograph: { type: string, description: Base64 data URI (image/jpeg, image/png, image/webp) }
 *         removePhotograph: { type: boolean, description: Set true on update to clear photograph }
 *         stateId: { type: string, format: uuid }
 *         districtId: { type: string, format: uuid }
 *         subDistrictId: { type: string, format: uuid }
 *         blockId: { type: string, format: uuid }
 *         gramPanchayatId: { type: string, format: uuid }
 *         villageId: { type: string, format: uuid }
 *         documentType: { type: string }
 *         documentFile: { type: string, description: Base64 data URI (jpg, jpeg, png, pdf) }
 *         password: { type: string, description: Defaults to the phone number on create }
 *         status: { type: boolean }
 *     AnyUserFields:
 *       type: object
 *       properties:
 *         roleId: { type: string, format: uuid, description: Target role UUID (required on create unless role is provided) }
 *         role: { type: string, description: Target role name (e.g. Admin, SPOC, Stakeholder, Villager, or custom role name) }
 *         fullName: { type: string }
 *         email: { type: string, format: email }
 *         username: { type: string }
 *         password: { type: string, minLength: 8 }
 *         confirmPassword: { type: string }
 *         phoneNumber: { type: string, description: 10 digits }
 *         organization: { type: string }
 *         designation: { type: string }
 *         address: { type: string }
 *         photograph: { type: string, description: Base64 data URI (image/jpeg, image/png, image/webp) }
 *         removePhotograph: { type: boolean }
 *         stateId: { type: string, format: uuid }
 *         districtId: { type: string, format: uuid }
 *         subDistrictId: { type: string, format: uuid }
 *         blockId: { type: string, format: uuid }
 *         gramPanchayatId: { type: string, format: uuid }
 *         villageId: { type: string, format: uuid }
 *         spocType: { type: string, enum: [SINGLE, MULTIPLE] }
 *         villageIds:
 *           type: array
 *           items: { type: string, format: uuid }
 *         status: { type: boolean }
 *     ProfileUpdateFields:
 *       type: object
 *       properties:
 *         fullName: { type: string }
 *         firstName: { type: string, description: Villager profile }
 *         lastName: { type: string, description: Villager profile }
 *         fatherHusbandName: { type: string, description: Villager profile }
 *         gender: { type: string, enum: [MALE, FEMALE, OTHER] }
 *         dateOfBirth: { type: string, format: date }
 *         religion: { type: string }
 *         category: { type: string }
 *         caste: { type: string }
 *         voterId: { type: string }
 *         khasraNumber: { type: string }
 *         email: { type: string, format: email }
 *         username: { type: string }
 *         phoneNumber: { type: string, description: 10 digits }
 *         organization: { type: string }
 *         designation: { type: string }
 *         address: { type: string }
 *         photograph: { type: string, description: Base64 data URI (image/jpeg, image/png, image/webp) }
 *         profileImage: { type: string, description: Alias for photograph }
 *         removePhotograph: { type: boolean }
 *         currentPassword: { type: string, description: Verified if provided when changing password }
 *         newPassword: { type: string, minLength: 8 }
 *         password: { type: string, minLength: 8, description: Alias for newPassword }
 *         confirmPassword: { type: string }
 */

/**
 * @swagger
 * /api/user/admin/create:
 *   post:
 *     summary: Create an admin
 *     tags: [User]
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             allOf:
 *               - $ref: '#/components/schemas/AdminFields'
 *               - type: object
 *                 required: [fullName, email, password, confirmPassword, phoneNumber]
 *     responses:
 *       201: { description: Admin created successfully }
 *       400: { description: Validation error or duplicate email/username }
 *       404: { description: Admin role not found }
 */
userRouter.post('/admin/create', createAdmin);

/**
 * @swagger
 * /api/user/admin/update/{id}:
 *   put:
 *     summary: Update an admin (password optional)
 *     tags: [User]
 *     security: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AdminFields'
 *     responses:
 *       200: { description: Admin updated successfully }
 *       400: { description: Validation error, invalid id, or duplicate }
 *       404: { description: Admin not found }
 */
userRouter.put('/admin/update/:id', updateAdmin);

/**
 * @swagger
 * /api/user/spoc/create:
 *   post:
 *     summary: Create a SPOC
 *     tags: [User]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             allOf:
 *               - $ref: '#/components/schemas/SpocFields'
 *               - type: object
 *                 required: [fullName, email, username, password, confirmPassword, phoneNumber, spocType, villageIds]
 *     responses:
 *       201: { description: SPOC created successfully }
 *       400: { description: Validation error, duplicate, or invalid villages }
 *       404: { description: Role or location not found }
 */
userRouter.post('/spoc/create', Auth, createSpoc);

/**
 * @swagger
 * /api/user/spoc/update/{id}:
 *   put:
 *     summary: Update a SPOC (password optional)
 *     tags: [User]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/SpocFields'
 *     responses:
 *       200: { description: SPOC updated successfully }
 *       400: { description: Validation error, invalid id, duplicate, or invalid villages }
 *       404: { description: SPOC or location not found }
 */
userRouter.put('/spoc/update/:id', Auth, updateSpoc);

/**
 * @swagger
 * /api/user/stakeholder/create:
 *   post:
 *     summary: Create a stakeholder
 *     tags: [User]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             allOf:
 *               - $ref: '#/components/schemas/StakeholderFields'
 *               - type: object
 *                 required: [fullName, email, username, password, confirmPassword, phoneNumber, organization, designation]
 *     responses:
 *       201: { description: Stakeholder created successfully }
 *       400: { description: Validation error or duplicate email/username }
 *       404: { description: Role or location not found }
 */
userRouter.post('/stakeholder/create', Auth, createStakeholder);

/**
 * @swagger
 * /api/user/stakeholder/update/{id}:
 *   put:
 *     summary: Update a stakeholder (password optional)
 *     tags: [User]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/StakeholderFields'
 *     responses:
 *       200: { description: Stakeholder updated successfully }
 *       400: { description: Validation error, invalid id, or duplicate }
 *       404: { description: Stakeholder or location not found }
 */
userRouter.put('/stakeholder/update/:id', Auth, updateStakeholder);

/**
 * @swagger
 * /api/user/villager/create:
 *   post:
 *     summary: Register a villager (JSON with Base64 files, villager ID auto-generated unless MANUAL)
 *     tags: [User]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             allOf:
 *               - $ref: '#/components/schemas/VillagerFields'
 *               - type: object
 *                 required: [firstName, lastName, fatherHusbandName, gender, category, aadharNumber, phoneNumber, stateId, districtId, subDistrictId, blockId, villageId]
 *     responses:
 *       201: { description: Villager created successfully }
 *       400: { description: Validation error, duplicate, or invalid file }
 *       404: { description: Role or location not found }
 */
userRouter.post('/villager/create', Auth, createVillager);

/**
 * @swagger
 * /api/user/villager/update/{id}:
 *   put:
 *     summary: Update a villager (JSON; send Base64 files only to replace them)
 *     tags: [User]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/VillagerFields'
 *     responses:
 *       200: { description: Villager updated successfully }
 *       400: { description: Validation error, invalid id, duplicate, or invalid file }
 *       404: { description: Villager or location not found }
 */
userRouter.put('/villager/update/:id', Auth, updateVillager);

/**
 * @swagger
 * /api/user/profile:
 *   get:
 *     summary: Get the logged-in user's profile
 *     tags: [User]
 *     responses:
 *       200: { description: Profile fetched successfully }
 *       401: { description: Unauthorized }
 *       404: { description: Profile not found }
 *   put:
 *     summary: Update the logged-in user's profile (JSON with optional Base64 photograph)
 *     tags: [User]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ProfileUpdateFields'
 *     responses:
 *       200: { description: Profile updated successfully }
 *       400: { description: Validation error, duplicate field, or invalid password/image }
 *       401: { description: Unauthorized }
 *       404: { description: User not found }
 */
userRouter.get('/profile', Auth, getMyProfile);
userRouter.put('/profile', Auth, updateMyProfile);

/**
 * @swagger
 * /api/user/create:
 *   post:
 *     summary: Create a user for any built-in or custom role (Admin only)
 *     tags: [User]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AnyUserFields'
 *     responses:
 *       201: { description: User created successfully }
 *       400: { description: Validation error or duplicate email/username/aadhar/villagerCode }
 *       403: { description: Only Admin can create users across roles }
 *       404: { description: Role or location not found }
 */
userRouter.post('/create', Auth, createAnyUser);

/**
 * @swagger
 * /api/user/update/{id}:
 *   put:
 *     summary: Update a user of any built-in or custom role (Admin only)
 *     tags: [User]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AnyUserFields'
 *     responses:
 *       200: { description: User updated successfully }
 *       400: { description: Validation error, invalid id, or duplicate field }
 *       403: { description: Only Admin can update users }
 *       404: { description: User, role, or location not found }
 */
userRouter.put('/update/:id', Auth, updateAnyUser);

/**
 * @swagger
 * /api/user/delete/{id}:
 *   delete:
 *     summary: Soft delete any user by ID (Admin only; cannot delete own active account)
 *     tags: [User]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: User deleted successfully }
 *       400: { description: Invalid user id or attempting to delete own account }
 *       403: { description: Only Admin can delete users }
 *       404: { description: User not found }
 */
userRouter.delete('/delete/:id', Auth, deleteAnyUser);

/**
 * @swagger
 * /api/user/list:
 *   get:
 *     summary: List users (optionally filtered by role, roleId, location, status, and search; SPOC login automatically scopes to villagers in SPOC's assigned villages)
 *     tags: [User]
 *     parameters:
 *       - { in: query, name: role, schema: { type: string, enum: [admin, spoc, stakeholder, villager] }, description: Optional. Omit to get all users (SPOC always receives villagers). }
 *       - { in: query, name: roleId, schema: { type: string, format: uuid }, description: Optional role UUID filter (ignored if role is supplied) }
 *       - { in: query, name: stateId, schema: { type: string, format: uuid } }
 *       - { in: query, name: districtId, schema: { type: string, format: uuid } }
 *       - { in: query, name: subDistrictId, schema: { type: string, format: uuid } }
 *       - { in: query, name: blockId, schema: { type: string, format: uuid } }
 *       - { in: query, name: gramPanchayatId, schema: { type: string, format: uuid } }
 *       - { in: query, name: villageId, schema: { type: string, format: uuid }, description: "SPOCs assigned to this village and villagers living in it." }
 *       - { in: query, name: spocType, schema: { type: string, enum: [SINGLE, MULTIPLE] }, description: Returns only SPOCs of that type. }
 *       - { in: query, name: status, schema: { type: boolean }, description: Filter by active/inactive status }
 *       - { in: query, name: search, schema: { type: string }, description: Search by fullName, firstName, lastName, villagerCode, or voterId }
 *     responses:
 *       200: { description: List of users, each with its role }
 *       400: { description: Invalid role or filter }
 */
userRouter.get('/list', Auth, listUsers);

/**
 * @swagger
 * /api/user/{role}/get/{id}:
 *   get:
 *     summary: Get one user of a role
 *     tags: [User]
 *     parameters:
 *       - { in: path, name: role, required: true, schema: { type: string, enum: [admin, spoc, stakeholder, villager] } }
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: User details }
 *       400: { description: Invalid role or id }
 *       404: { description: User not found }
 */
userRouter.get('/:role/get/:id', Auth, getUserByRole);

/**
 * @swagger
 * /api/user/{role}/delete/{id}:
 *   delete:
 *     summary: Delete a user of a role (soft delete)
 *     tags: [User]
 *     parameters:
 *       - { in: path, name: role, required: true, schema: { type: string, enum: [admin, spoc, stakeholder, villager] } }
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: User deleted successfully }
 *       400: { description: Invalid role or id }
 *       404: { description: User not found }
 */
userRouter.delete('/:role/delete/:id', Auth, deleteUserByRole);

export default userRouter;