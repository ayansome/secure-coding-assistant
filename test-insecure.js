// This file contains intentionally insecure code for testing

const express = require('express');
const app = express();

// BAD: Hardcoded API key, realistic high-entropy value
const api_key = "FAKE_TEST_xK9pQ2mN7vR4wL8yT3zJ6h";

// BAD: Hardcoded password, realistic high-entropy value
const password = "Xk9#mQ2vP$wL8nR4";

// BAD: Hardcoded token, realistic high-entropy value
const auth_token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyIjoiYWRtaW4ifQ.aB3xY9zK2mN8pQ5";

// SAFE: ordinary low-entropy strings, should NOT be flagged
const pageTitle = "Welcome to our application";
const buttonLabel = "Click here to continue";
// BAD: Route with no auth middleware
app.get('/admin/users', function(req, res) {
    res.send('List of all users');
});
// SAFE: public route, not sensitive, should NOT be flagged even without auth
app.get('/about', function(req, res) {
    res.send('About our company');
});

// SAFE: arrow function style on a sensitive path WITH auth middleware, should NOT be flagged
app.get('/admin/settings', authMiddleware, (req, res) => {
    res.send('Settings page');
});

// BAD: arrow function style, sensitive path, no middleware, SHOULD be flagged
app.get('/api/users', (req, res) => {
    res.send('User list via arrow function');
});

// BAD: Using eval
const userInput = '2 + 2';
const result = eval(userInput);
// SAFE: eval on a hardcoded constant, not user input
const mathExpression = '2 + 2';
const safeResult = eval(mathExpression);
// Genuinely literal eval call for testing
const literalTest = eval("2 + 2");

// BAD: Route with no auth middleware
app.post('/admin/delete', function(req, res) {
    res.send('Deleted');
});

app.listen(3000);