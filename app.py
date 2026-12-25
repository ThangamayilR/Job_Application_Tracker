# ========================================
# 1. IMPORTS
# ========================================

from flask import (
    Flask, render_template, request,
    jsonify, Response, session
)

from werkzeug.security import (
    generate_password_hash,
    check_password_hash
)

from functools import wraps
import sqlite3
import os
import csv
import io
import re


# ========================================
# 2. FLASK CONFIGURATION
# ========================================

app = Flask(__name__)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATABASE = os.path.join(BASE_DIR, "jobs.db")

# Local development key.
# Production-ல் இதை environment variable மூலம் மாற்ற வேண்டும்.
app.secret_key = os.environ.get(
    "SECRET_KEY",
    "change-this-secret-key-before-deployment"
)

app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax"
)


# ========================================
# 3. DATABASE CONNECTION
# ========================================

def get_db_connection():

    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row

    return conn


# ========================================
# 4. CREATE TABLES AND MIGRATION
# ========================================

def create_table():

    conn = get_db_connection()

    # Users table
    conn.execute("""
        CREATE TABLE IF NOT EXISTS users (

            id INTEGER PRIMARY KEY AUTOINCREMENT,

            name TEXT NOT NULL,

            email TEXT NOT NULL UNIQUE,

            password TEXT NOT NULL,

            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP

        )
    """)

    # Profiles table
    conn.execute("""
        CREATE TABLE IF NOT EXISTS profiles (

            id INTEGER PRIMARY KEY AUTOINCREMENT,

            user_id INTEGER NOT NULL UNIQUE,

            name TEXT,

            mobile TEXT,

            email TEXT,

            skills TEXT,

            education TEXT,

            FOREIGN KEY (user_id) REFERENCES users(id)

        )
    """)

    # Jobs table - preserve existing structure
    conn.execute("""
        CREATE TABLE IF NOT EXISTS jobs (

            id INTEGER PRIMARY KEY AUTOINCREMENT,

            company TEXT NOT NULL,

            role TEXT NOT NULL,

            location TEXT,

            applied_date TEXT,

            status TEXT DEFAULT 'Applied',

            job_type TEXT,

            salary TEXT,

            notes TEXT

        )
    """)

    # Check existing columns
    existing_columns = {
        row["name"]
        for row in conn.execute(
            "PRAGMA table_info(jobs)"
        ).fetchall()
    }

    # Add missing columns safely
    new_columns = {
        "location": "TEXT",
        "applied_date": "TEXT",
        "status": "TEXT DEFAULT 'Applied'",
        "job_type": "TEXT",
        "salary": "TEXT",
        "notes": "TEXT",
        "user_id": "INTEGER"
    }

    for column, data_type in new_columns.items():

        if column not in existing_columns:

            conn.execute(
                f"ALTER TABLE jobs ADD COLUMN {column} {data_type}"
            )

    conn.commit()
    conn.close()


# ========================================
# 5. LOGIN REQUIRED DECORATOR
# ========================================

def login_required(function):

    @wraps(function)
    def wrapper(*args, **kwargs):

        if "user_id" not in session:

            return jsonify({
                "error": "Please login first."
            }), 401

        return function(*args, **kwargs)

    return wrapper


# ========================================
# 6. HOME PAGE
# ========================================

@app.route("/")
def home():

    return render_template("index.html")


# ========================================
# 7. REGISTER
# ========================================

@app.route("/api/register", methods=["POST"])
def register():

    data = request.get_json(silent=True) or {}

    name = str(data.get("name") or "").strip()
    email = str(data.get("email") or "").strip().lower()
    password = str(data.get("password") or "")

    if not name or not email or not password:

        return jsonify({
            "error": "All fields are required."
        }), 400

    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):

        return jsonify({
            "error": "Please enter a valid email address."
        }), 400

    if len(password) < 8:

        return jsonify({
            "error": "Password must contain at least 8 characters."
        }), 400

    hashed_password = generate_password_hash(password)

    conn = get_db_connection()

    try:

        # Check whether this is the first account
        existing_users = conn.execute(
            "SELECT COUNT(*) AS total FROM users"
        ).fetchone()["total"]

        cursor = conn.execute("""
            INSERT INTO users (name, email, password)

            VALUES (?, ?, ?)
        """, (
            name,
            email,
            hashed_password
        ))

        user_id = cursor.lastrowid

        # Create an empty profile
        conn.execute("""
            INSERT INTO profiles (
                user_id,
                name,
                email
            )

            VALUES (?, ?, ?)
        """, (
            user_id,
            name,
            email
        ))

        # Give existing old applications to the first account only
        if existing_users == 0:

            conn.execute("""
                UPDATE jobs
                SET user_id = ?
                WHERE user_id IS NULL
            """, (user_id,))

        conn.commit()

        return jsonify({
            "message": "Registration successful. Please login."
        }), 201

    except sqlite3.IntegrityError:

        conn.rollback()

        return jsonify({
            "error": "This email is already registered."
        }), 409

    finally:

        conn.close()


# ========================================
# 8. LOGIN
# ========================================

@app.route("/api/login", methods=["POST"])
def login():

    data = request.get_json(silent=True) or {}

    email = str(data.get("email") or "").strip().lower()
    password = str(data.get("password") or "")

    if not email or not password:

        return jsonify({
            "error": "Email and password are required."
        }), 400

    conn = get_db_connection()

    user = conn.execute("""
        SELECT *
        FROM users
        WHERE email = ?
    """, (email,)).fetchone()

    conn.close()

    if user is None or not check_password_hash(
        user["password"], password
    ):

        return jsonify({
            "error": "Invalid email or password."
        }), 401

    session.clear()

    session["user_id"] = user["id"]

    session["user_name"] = user["name"]

    return jsonify({
        "message": "Login successful.",
        "user": {
            "id": user["id"],
            "name": user["name"],
            "email": user["email"]
        }
    })


# ========================================
# 9. CURRENT USER
# ========================================

@app.route("/api/me", methods=["GET"])
@login_required
def current_user():

    conn = get_db_connection()

    user = conn.execute("""
        SELECT id, name, email
        FROM users
        WHERE id = ?
    """, (session["user_id"],)).fetchone()

    conn.close()

    if user is None:

        session.clear()

        return jsonify({
            "error": "User account not found."
        }), 401

    return jsonify(dict(user))


# ========================================
# 10. LOGOUT
# ========================================

@app.route("/api/logout", methods=["POST"])
@login_required
def logout():

    session.clear()

    return jsonify({
        "message": "Logout successful."
    })


# ========================================
# 11. GET PROFILE
# ========================================

@app.route("/api/profile", methods=["GET"])
@login_required
def get_profile():

    conn = get_db_connection()

    profile = conn.execute("""
        SELECT
            profiles.name,
            profiles.mobile,
            profiles.email,
            profiles.skills,
            profiles.education

        FROM profiles

        WHERE profiles.user_id = ?
    """, (session["user_id"],)).fetchone()

    conn.close()

    if profile is None:

        return jsonify({
            "error": "Profile not found."
        }), 404

    return jsonify(dict(profile))


# ========================================
# 12. SAVE / UPDATE PROFILE
# ========================================

@app.route("/api/profile", methods=["PUT"])
@login_required
def update_profile():

    data = request.get_json(silent=True) or {}

    name = str(data.get("name") or "").strip()
    mobile = str(data.get("mobile") or "").strip()
    email = str(data.get("email") or "").strip().lower()
    skills = str(data.get("skills") or "").strip()
    education = str(data.get("education") or "").strip()

    if not name or not email:

        return jsonify({
            "error": "Name and email are required."
        }), 400

    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):

        return jsonify({
            "error": "Please enter a valid email address."
        }), 400

    conn = get_db_connection()

    try:

        # Update profile
        conn.execute("""
            UPDATE profiles

            SET
                name = ?,
                mobile = ?,
                email = ?,
                skills = ?,
                education = ?

            WHERE user_id = ?
        """, (
            name,
            mobile,
            email,
            skills,
            education,
            session["user_id"]
        ))

        # Update account display name
        conn.execute("""
            UPDATE users
            SET name = ?
            WHERE id = ?
        """, (
            name,
            session["user_id"]
        ))

        session["user_name"] = name

        conn.commit()

        return jsonify({
            "message": "Profile saved successfully."
        })

    finally:

        conn.close()


# ========================================
# 13. GET ALL USER APPLICATIONS
# ========================================

@app.route("/api/jobs", methods=["GET"])
@login_required
def get_jobs():

    conn = get_db_connection()

    jobs = conn.execute("""
        SELECT *
        FROM jobs

        WHERE user_id = ?

        ORDER BY id DESC
    """, (session["user_id"],)).fetchall()

    conn.close()

    return jsonify([
        dict(job) for job in jobs
    ])


# ========================================
# 14. ADD APPLICATION
# ========================================

@app.route("/api/jobs", methods=["POST"])
@login_required
def add_job():

    data = request.get_json(silent=True) or {}

    company = str(data.get("company") or "").strip()
    role = str(data.get("role") or "").strip()
    applied_date = str(data.get("applied_date") or "").strip()

    if not company or not role or not applied_date:

        return jsonify({
            "error": "Company, role and applied date are required."
        }), 400

    conn = get_db_connection()

    cursor = conn.execute("""
        INSERT INTO jobs (

            company,
            role,
            location,
            applied_date,
            status,
            job_type,
            salary,
            notes,
            user_id

        )

        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)

    """, (
        company,
        role,
        data.get("location", ""),
        applied_date,
        data.get("status", "Applied"),
        data.get("job_type", ""),
        data.get("salary", ""),
        data.get("notes", ""),
        session["user_id"]
    ))

    job_id = cursor.lastrowid

    conn.commit()
    conn.close()

    return jsonify({
        "message": "Application added successfully!",
        "id": job_id
    }), 201


# ========================================
# 15. UPDATE APPLICATION
# ========================================

@app.route("/api/jobs/<int:job_id>", methods=["PUT"])
@login_required
def update_job(job_id):

    data = request.get_json(silent=True) or {}

    company = str(data.get("company") or "").strip()
    role = str(data.get("role") or "").strip()
    applied_date = str(data.get("applied_date") or "").strip()

    if not company or not role or not applied_date:

        return jsonify({
            "error": "Company, role and applied date are required."
        }), 400

    conn = get_db_connection()

    cursor = conn.execute("""
        UPDATE jobs

        SET
            company = ?,
            role = ?,
            location = ?,
            applied_date = ?,
            status = ?,
            job_type = ?,
            salary = ?,
            notes = ?

        WHERE id = ?
        AND user_id = ?

    """, (
        company,
        role,
        data.get("location", ""),
        applied_date,
        data.get("status", "Applied"),
        data.get("job_type", ""),
        data.get("salary", ""),
        data.get("notes", ""),
        job_id,
        session["user_id"]
    ))

    conn.commit()
    updated = cursor.rowcount

    conn.close()

    if updated == 0:

        return jsonify({
            "error": "Application not found."
        }), 404

    return jsonify({
        "message": "Application updated successfully!"
    })


# ========================================
# 16. DELETE APPLICATION
# ========================================

@app.route("/api/jobs/<int:job_id>", methods=["DELETE"])
@login_required
def delete_job(job_id):

    conn = get_db_connection()

    cursor = conn.execute("""
        DELETE FROM jobs

        WHERE id = ?
        AND user_id = ?

    """, (
        job_id,
        session["user_id"]
    ))

    conn.commit()

    deleted = cursor.rowcount

    conn.close()

    if deleted == 0:

        return jsonify({
            "error": "Application not found."
        }), 404

    return jsonify({
        "message": "Application deleted successfully!"
    })


# ========================================
# 17. DASHBOARD STATISTICS
# ========================================

@app.route("/api/dashboard", methods=["GET"])
@login_required
def dashboard():

    conn = get_db_connection()

    jobs = conn.execute("""
        SELECT status, COUNT(*) AS count

        FROM jobs

        WHERE user_id = ?

        GROUP BY status
    """, (session["user_id"],)).fetchall()

    conn.close()

    statistics = {
        "applied": 0,
        "interview": 0,
        "selected": 0,
        "rejected": 0,
        "total": 0
    }

    for job in jobs:

        status = (
            job["status"] or "Applied"
        ).strip().lower()

        count = job["count"]

        if status in statistics:

            statistics[status] += count

        statistics["total"] += count

    return jsonify(statistics)


# ========================================
# 18. ANALYTICS
# ========================================

@app.route("/api/analytics", methods=["GET"])
@login_required
def analytics():

    conn = get_db_connection()

    monthly = conn.execute("""
        SELECT
            strftime('%Y-%m', applied_date) AS month,
            COUNT(*) AS count

        FROM jobs

        WHERE user_id = ?
        AND applied_date IS NOT NULL
        AND applied_date != ''

        GROUP BY month
        ORDER BY month
    """, (session["user_id"],)).fetchall()

    status_data = conn.execute("""
        SELECT status, COUNT(*) AS count

        FROM jobs

        WHERE user_id = ?

        GROUP BY status
    """, (session["user_id"],)).fetchall()

    company_data = conn.execute("""
        SELECT company, COUNT(*) AS count

        FROM jobs

        WHERE user_id = ?

        GROUP BY company
        ORDER BY count DESC
        LIMIT 5
    """, (session["user_id"],)).fetchall()

    total = conn.execute("""
        SELECT COUNT(*)
        FROM jobs
        WHERE user_id = ?
    """, (session["user_id"],)).fetchone()[0]

    selected = conn.execute("""
        SELECT COUNT(*)

        FROM jobs

        WHERE user_id = ?
        AND LOWER(TRIM(status)) = 'selected'
    """, (session["user_id"],)).fetchone()[0]

    conn.close()

    success_rate = (
        round((selected / total) * 100, 2)
        if total > 0 else 0
    )

    return jsonify({

        "monthly_applications": [
            dict(row) for row in monthly
        ],

        "status_breakdown": [
            dict(row) for row in status_data
        ],

        "top_companies": [
            dict(row) for row in company_data
        ],

        "success_rate": success_rate,

        "total_applications": total

    })


# ========================================
# 19. EXPORT USER APPLICATIONS TO CSV
# ========================================

@app.route("/api/export/csv", methods=["GET"])
@login_required
def export_csv():

    conn = get_db_connection()

    jobs = conn.execute("""
        SELECT
            id,
            company,
            role,
            location,
            applied_date,
            status,
            job_type,
            salary,
            notes

        FROM jobs

        WHERE user_id = ?

        ORDER BY id DESC
    """, (session["user_id"],)).fetchall()

    conn.close()

    output = io.StringIO()

    writer = csv.writer(output)

    writer.writerow([
        "ID",
        "Company",
        "Job Role",
        "Location",
        "Applied Date",
        "Status",
        "Job Type",
        "Salary",
        "Notes"
    ])

    for job in jobs:

        writer.writerow(list(job))

    csv_content = "\ufeff" + output.getvalue()

    return Response(

        csv_content,

        mimetype="text/csv",

        headers={
            "Content-Disposition":
            "attachment; filename=job_applications.csv"
        }

    )


# ========================================
# 20. START FLASK APPLICATION
# ========================================

if __name__ == "__main__":

    create_table()

    app.run(debug=True)