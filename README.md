# Bible Tools

A website of Bible study aids. The main feature is the Genealogy Project, an interactive viewer for comparing the family lines recorded in the Bible.

## First-time setup

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and start it.
2. Create a file named `.env` in this folder with two passwords of your choice. Use only letters and numbers.

   ```
   POSTGRES_PASSWORD=ChooseOne1
   WEB_DB_PASSWORD=ChooseAnother2
   ```

## Run the site

```
docker compose up -d --build
```

Open <http://localhost:4321>. Run the same command again after changing the code.

| Task | Command |
|---|---|
| See what's running | `docker compose ps` |
| See logs | `docker compose logs` |
| Stop everything | `docker compose down` |

## Update the genealogies

Edit `database/genealogy.xlsx`, then run:

```
py -m pip install openpyxl
py database/build_sql.py
docker compose up -d --force-recreate
```

On Mac or Linux, use `python3` instead of `py`. The first line is only needed once. The second turns the spreadsheet into `database/data.sql`, or lists what needs fixing. The database is rebuilt from that file every time it starts, so changes made directly in the database are not kept.

## Develop

The site has a Rust backend (`backend/`) and a frontend built with Node.js (`frontend/`). To see code changes as you save them:

1. Install [Rust](https://rustup.rs) and [Node.js](https://nodejs.org). On Windows, Rust also needs the C++ build tools, which its installer offers to add.
2. Add this line to `.env`, using your own `WEB_DB_PASSWORD`:

   ```
   DATABASE_URL=postgres://website:ChooseAnother2@127.0.0.1:5432/bible
   ```

3. Start the database and the backend:

   ```
   docker compose up -d db
   cd backend
   cargo run
   ```

4. In a second terminal, start the frontend:

   ```
   cd frontend
   npm install
   npm run dev
   ```

Open <http://localhost:5173>. Frontend changes appear as you save. After changing the backend, stop it with Ctrl+C and run `cargo run` again.

## Test

With the database running:

```
cd backend
cargo test
```
