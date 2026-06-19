# SQL INJECTION SHOWCASE
# A realistic Flask-style application demonstrating the full path
# from untrusted HTTP request input to database execution

import sqlite3
from flask import Flask, request

app = Flask(__name__)

# ============================================
# BAD EXAMPLE 1: request value used directly in string formatting
# ============================================
@app.route('/user')
def get_user_format():
    user_id = request.args.get('id')
    conn = sqlite3.connect("database.db")
    cursor = conn.cursor()
    # VULNERABLE: untrusted request value flows into the query string via % formatting
    cursor.execute("SELECT * FROM users WHERE id = %s" % user_id)
    return cursor.fetchall()

# ============================================
# BAD EXAMPLE 2: request value used directly in an f-string
# ============================================
@app.route('/search')
def get_user_fstring():
    search_term = request.args.get('name')
    conn = sqlite3.connect("database.db")
    cursor = conn.cursor()
    # VULNERABLE: untrusted request value is interpolated directly into the SQL string
    cursor.execute(f"SELECT * FROM users WHERE name = {search_term}")
    return cursor.fetchall()

# ============================================
# BAD EXAMPLE 3: request value passed straight into execute with no formatting at all
# ============================================
@app.route('/lookup')
def get_user_direct():
    raw_query = request.args.get('q')
    conn = sqlite3.connect("database.db")
    cursor = conn.cursor()
    # VULNERABLE: tainted request value passed straight into execute()
    cursor.execute(raw_query)
    return cursor.fetchall()

# ============================================
# GOOD EXAMPLE: request value used with a parameterized query
# ============================================
@app.route('/user/safe')
def get_user_safe():
    user_id = request.args.get('id')
    conn = sqlite3.connect("database.db")
    cursor = conn.cursor()
    # SAFE: user_id is passed as a separate bound parameter, not concatenated into the query string
    cursor.execute("SELECT * FROM users WHERE id = %s", (user_id,))
    return cursor.fetchall()

# ============================================
# GOOD EXAMPLE: same parameterization with named placeholder style
# ============================================
@app.route('/user/safe2')
def get_user_safe_named():
    user_id = request.args.get('id')
    conn = sqlite3.connect("database.db")
    cursor = conn.cursor()
    # SAFE: same pattern, different placeholder syntax, still parameterized
    cursor.execute("SELECT * FROM users WHERE id = ?", (user_id,))
    return cursor.fetchall()

# ============================================
# NORMAL CODE: routine database operations with no user input involved at all
# These should NEVER be flagged regardless of syntax used
# ============================================

def create_users_table():
    conn = sqlite3.connect("database.db")
    cursor = conn.cursor()
    # Normal table setup, no request data involved
    cursor.execute("CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT)")
    conn.commit()

def get_all_users():
    conn = sqlite3.connect("database.db")
    cursor = conn.cursor()
    # Normal query with a fixed, hardcoded string, no request involved
    cursor.execute("SELECT * FROM users")
    return cursor.fetchall()

def count_active_sessions():
    conn = sqlite3.connect("database.db")
    cursor = conn.cursor()
    # Uses the same risky % formatting syntax as the bad examples above,
    # but the value is an internal constant, never derived from request data
    status = "active"
    cursor.execute("SELECT COUNT(*) FROM sessions WHERE status = '%s'" % status)
    return cursor.fetchone()

# ============================================
# EVAL INJECTION EXAMPLES (kept for completeness)
# ============================================

@app.route('/calculate')
def calculate():
    user_input = request.args.get('expr')
    # BAD: tainted request value passed into eval()
    result = eval(user_input)
    return str(result)

def safe_calculate():
    # SAFE: eval on a hardcoded literal, not request-derived
    safe_result = eval("2 + 2")
    return safe_result
# ============================================
# REGRESSION TEST: mirrors a real documented Semgrep false positive
# (github.com/semgrep/semgrep-rules/issues/2898)
# A log statement containing a SQL-like word, fed from request data,
# should NOT be flagged, since it never reaches a database execute call
# ============================================
import logging

@app.route('/delete-item')
def delete_item_log():
    item_name = request.args.get('name')
    # This should NOT be flagged: it's a log statement, not a SQL execute call,
    # even though it's derived from request data and contains the word "delete"
    logging.info("Will delete resource " + item_name)
    return "logged"