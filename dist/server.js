import app from "./app.js";
const port = Number(process.env.PORT) || 5000;
app.listen(port, (err) => {
    if (err)
        throw err;
    console.log(`Backend listening on http://localhost:${port}`);
});
