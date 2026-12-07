const pool = require("../config/db");

// GET /api/products
const getProducts = async (req, res) => {
    try {
        const { search } = req.query;

        let query = `
            SELECT
                id,
                category_id,
                name,
                brand,
                description,
                unit,
                pack_size,
                status,
                gst_rate,
                created_at,
                updated_at
            FROM products
            WHERE status = 'ACTIVE'
        `;

        const values = [];

        if (search) {
            query += `
                AND (
                    name ILIKE $1
                    OR brand ILIKE $1
                )
            `;

            values.push(`%${search}%`);
        }

        query += ` ORDER BY name ASC`;

        const result = await pool.query(query, values);

        res.status(200).json({
            count: result.rows.length,
            products: result.rows
        });

    } catch (error) {
        console.error("Get products error:", error);

        res.status(500).json({
            message: "Failed to fetch products"
        });
    }
};


// GET /api/products/:productId
const getProductById = async (req, res) => {
    try {
        const { productId } = req.params;

        const result = await pool.query(
            `
            SELECT
                id,
                category_id,
                name,
                brand,
                description,
                unit,
                pack_size,
                status,
                gst_rate,
                created_at,
                updated_at
            FROM products
            WHERE id = $1
            `,
            [productId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Product not found"
            });
        }

        res.status(200).json({
            product: result.rows[0]
        });

    } catch (error) {
        console.error("Get product error:", error);

        res.status(500).json({
            message: "Failed to fetch product"
        });
    }
};


// POST /api/products
const createProduct = async (req, res) => {
    try {
        const {
            category_id,
            name,
            brand,
            description,
            unit,
            pack_size,
            gst_rate
        } = req.body;

        // Validate required fields
        if (!category_id || !name || !unit) {
            return res.status(400).json({
                message: "category_id, name and unit are required"
            });
        }

        // Check if category exists
        const categoryResult = await pool.query(
            `
            SELECT id
            FROM categories
            WHERE id = $1
            `,
            [category_id]
        );

        if (categoryResult.rows.length === 0) {
            return res.status(404).json({
                message: "Category not found"
            });
        }

        // Create product
        const result = await pool.query(
            `
            INSERT INTO products (
                category_id,
                name,
                brand,
                description,
                unit,
                pack_size,
                gst_rate
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING
                id,
                category_id,
                name,
                brand,
                description,
                unit,
                pack_size,
                status,
                gst_rate,
                created_at,
                updated_at
            `,
            [
                category_id,
                name,
                brand || null,
                description || null,
                unit,
                pack_size || null,
                gst_rate || null
            ]
        );

        res.status(201).json({
            message: "Product created successfully",
            product: result.rows[0]
        });

    } catch (error) {
        console.error("Create product error:", error);

        res.status(500).json({
            message: "Failed to create product"
        });
    }
};
// PUT /api/products/:productId
const updateProduct = async (req, res) => {
    try {
        const { productId } = req.params;

        const {
            category_id,
            name,
            brand,
            description,
            unit,
            pack_size,
            gst_rate,
            status
        } = req.body;

        // Check if product exists
        const productResult = await pool.query(
            `
            SELECT id
            FROM products
            WHERE id = $1
            `,
            [productId]
        );

        if (productResult.rows.length === 0) {
            return res.status(404).json({
                message: "Product not found"
            });
        }

        // If category_id is provided, verify category exists
        if (category_id) {
            const categoryResult = await pool.query(
                `
                SELECT id
                FROM categories
                WHERE id = $1
                `,
                [category_id]
            );

            if (categoryResult.rows.length === 0) {
                return res.status(404).json({
                    message: "Category not found"
                });
            }
        }

        const result = await pool.query(
            `
            UPDATE products
            SET
                category_id = COALESCE($1, category_id),
                name = COALESCE($2, name),
                brand = COALESCE($3, brand),
                description = COALESCE($4, description),
                unit = COALESCE($5, unit),
                pack_size = COALESCE($6, pack_size),
                gst_rate = COALESCE($7, gst_rate),
                status = COALESCE($8, status),
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $9
            RETURNING
                id,
                category_id,
                name,
                brand,
                description,
                unit,
                pack_size,
                status,
                gst_rate,
                created_at,
                updated_at
            `,
            [
                category_id || null,
                name || null,
                brand || null,
                description || null,
                unit || null,
                pack_size || null,
                gst_rate || null,
                status || null,
                productId
            ]
        );

        res.status(200).json({
            message: "Product updated successfully",
            product: result.rows[0]
        });

    } catch (error) {
        console.error("Update product error:", error);

        res.status(500).json({
            message: "Failed to update product"
        });
    }
};

// DELETE /api/products/:productId
const deactivateProduct = async (req, res) => {
    try {
        const { productId } = req.params;

        // Check if product exists
        const productResult = await pool.query(
            `
            SELECT id, status
            FROM products
            WHERE id = $1
            `,
            [productId]
        );

        if (productResult.rows.length === 0) {
            return res.status(404).json({
                message: "Product not found"
            });
        }

        // Check if product is already inactive
        if (productResult.rows[0].status === "INACTIVE") {
            return res.status(400).json({
                message: "Product is already inactive"
            });
        }

        // Deactivate product instead of deleting it
        const result = await pool.query(
            `
            UPDATE products
            SET
                status = 'INACTIVE',
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $1
            RETURNING
                id,
                category_id,
                name,
                brand,
                description,
                unit,
                pack_size,
                status,
                gst_rate,
                created_at,
                updated_at
            `,
            [productId]
        );

        res.status(200).json({
            message: "Product deactivated successfully",
            product: result.rows[0]
        });

    } catch (error) {
        console.error("Deactivate product error:", error);

        res.status(500).json({
            message: "Failed to deactivate product"
        });
    }
};


module.exports = {
    getProducts,
    getProductById,
    createProduct,
    updateProduct,
    deactivateProduct
    
};