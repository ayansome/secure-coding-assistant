// This file contains intentionally SECURE code for testing
// None of these should trigger any warnings

const express = require('express');
const app = express();

// GOOD: Using environment variables
const api_key = process.env.API_KEY;
const password = process.env.PASSWORD;
const auth_token = process.env.AUTH_TOKEN;

// GOOD: Route with auth middleware
app.get('/admin/users', authMiddleware, function(req, res) {
    res.send('List of all users');
});

// GOOD: No eval usage
const userInput = '{"name": "test"}';
const result = JSON.parse(userInput);

// GOOD: Route with auth middleware
app.post('/admin/delete', authMiddleware, function(req, res) {
    res.send('Deleted');
});

// GOOD: Regular string variable that is not a credential
const userName = "john";
const pageTitle = "Welcome";
const buttonText = "Click me";

app.listen(3000);
//