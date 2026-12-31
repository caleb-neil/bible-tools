import pandas as pd
import psycopg2
from psycopg2.extras import Json
from dotenv import load_dotenv
import sys
import os

load_dotenv()

# --- CONFIGURATION ---
DB_CONFIG = {
    "dbname": os.getenv("PGDATABASE"),
    "user": os.getenv("PGUSER"),
    "password": os.getenv("PGPASSWORD"),
    "host": os.getenv("PGHOST"),
}

# Connect to Database
try:
    conn = psycopg2.connect(**DB_CONFIG)
    cur = conn.cursor()
    print("Connected to database successfully.")
except Exception as e:
    print(f"Error connecting to database: {e}")
    sys.exit(1)

def get_or_create_source(source_name):
    """Finds a source ID or creates a new one."""
    cur.execute("SELECT id FROM sources WHERE name = %s", (source_name,))
    res = cur.fetchone()
    if res:
        return res[0]
    
    cur.execute("INSERT INTO sources (name) VALUES (%s) RETURNING id", (source_name,))
    return cur.fetchone()[0]

def upsert_person(name, discriminator, extra_data):
    """
    Finds a person by Name + Discriminator.
    - If found: Updates their JSON data with new keys (merges).
    - If not found: Creates them.
    Returns the person_id.
    """
    # Clean inputs
    name = str(name).strip()
    disc_val = str(discriminator).strip() if pd.notna(discriminator) else None
    
    # Clean extra_data: remove empty cells AND convert Numpy types to Python native types
    clean_data = {}
    for k, v in extra_data.items():
        if pd.notna(v):
            # .item() converts numpy.int64/float64 to standard int/float for JSON
            clean_data[k] = v.item() if hasattr(v, 'item') else v
    
    # Add discriminator to data so we can find them later
    if disc_val:
        clean_data['discriminator'] = disc_val

    # 1. Search for existing person
    sql_find = "SELECT id, data FROM people WHERE name = %s"
    params_find = [name]
    
    if disc_val:
        sql_find += " AND data->>'discriminator' = %s"
        params_find.append(disc_val)
    else:
        # Important: Only match people who HAVE NO discriminator
        sql_find += " AND (data->>'discriminator' IS NULL)"

    cur.execute(sql_find, tuple(params_find))
    result = cur.fetchone()

    if result:
        # UPDATE EXISTING
        person_id, existing_data = result
        if not existing_data: existing_data = {}
        
        # Only update if we have new data
        if clean_data:
            existing_data.update(clean_data) # Python dict merge
            cur.execute(
                "UPDATE people SET data = %s WHERE id = %s", 
                (Json(existing_data), person_id)
            )
        return person_id
    else:
        # INSERT NEW
        print(f"  -> Creating new person: {name} ({disc_val if disc_val else 'No Note'})")
        cur.execute(
            "INSERT INTO people (name, data) VALUES (%s, %s) RETURNING id",
            (name, Json(clean_data))
        )
        return cur.fetchone()[0]

# --- MAIN EXECUTION ---
def main():
    file_path = 'database/genealogy.xlsx'
    print(f"Reading {file_path}...")
    
    try:
        # Load the entire workbook so we can loop over all sheets
        xls = pd.ExcelFile(file_path)
    except FileNotFoundError:
        print(f"Error: {file_path} not found.")
        return

    print(f"Found sheets: {xls.sheet_names}")

    # Process all sheets in the Excel file
    for sheet_name in xls.sheet_names:
        print(f"\n--- Processing sheet: {sheet_name} ---")
        df = pd.read_excel(xls, sheet_name=sheet_name)

        # 1. Identify Dynamic Columns (Prefix logic)
        parent_cols = [col for col in df.columns if col.startswith('p_')]
        child_cols  = [col for col in df.columns if col.startswith('c_')]
        
        # 2. Iterate through Excel rows
        for index, row in df.iterrows():
            # Basic Columns (Required)
            source_name = row.get('Source')
            parent_name = row.get('Parent')
            child_name  = row.get('Child')
            
            # Skip empty rows or rows missing vital relationship data
            if pd.isna(source_name) or pd.isna(parent_name) or pd.isna(child_name):
                continue

            # Discriminators (Optional)
            p_disc = row.get('ParentNote')
            c_disc = row.get('ChildNote')
            
            # Build Data Dictionaries
            p_data = {col[2:]: row[col] for col in parent_cols}
            c_data = {col[2:]: row[col] for col in child_cols}

            # 3. DB Operations
            try:
                # Get IDs
                source_id = get_or_create_source(source_name)
                parent_id = upsert_person(parent_name, p_disc, p_data)
                child_id  = upsert_person(child_name, c_disc, c_data)

                # Insert Link (Lineage Entry)
                cur.execute("""
                    INSERT INTO lineage_entries (source_id, parent_id, child_id, sort_order)
                    VALUES (%s, %s, %s, %s)
                    ON CONFLICT (source_id, parent_id, child_id) 
                    DO UPDATE SET sort_order = EXCLUDED.sort_order
                """, (source_id, parent_id, child_id, index)) 
                
                # Commit PER ROW so an error on one row doesn't wipe out the others
                conn.commit()

            except Exception as e:
                print(f"Error on row {index} in {sheet_name}: {e}")
                # Rollback just this failed row's transaction to allow the script to keep running
                conn.rollback()
                continue

    print("\nSuccess! Database updated.")
    conn.close()

if __name__ == "__main__":
    main()