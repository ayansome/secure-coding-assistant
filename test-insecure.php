<?php

// BAD: Hardcoded password, realistic high-entropy value
$password = 'Xk9#mQ2vP$wL8nR4';

// BAD: Hardcoded API key, realistic high-entropy value
$api_key = "FAKE_TEST_xK9pQ2mN7vR4wL8yT3zJ6h";

// BAD: SQL injection via string concatenation
$conn = new mysqli("localhost", "user", "pass", "db");
$userId = $_GET['id'];
mysqli_query($conn, "SELECT * FROM users WHERE id = " . $userId);

// BAD: Weak cryptography
$hashed = md5($password);

// BAD: eval injection
$code = $_GET['code'];
eval($code);

?>