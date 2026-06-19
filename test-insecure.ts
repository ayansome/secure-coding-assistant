// This file contains intentionally insecure TypeScript code for testing

const express = require('express');
const app = express();

// BAD: Hardcoded API key, realistic high-entropy value
const api_key: string = "FAKE_TEST_xK9pQ2mN7vR4wL8yT3zJ6h";

// BAD: Hardcoded password, realistic high-entropy value
const password: string = "Xk9#mQ2vP$wL8nR4";

// BAD: Hardcoded token
const auth_token: string = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9";

// BAD: Using eval
const userInput: string = '2 + 2';
const result = eval(userInput);

export {};