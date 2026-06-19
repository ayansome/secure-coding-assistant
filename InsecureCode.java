import java.sql.*;
import java.security.*;

public class InsecureCode {

    // BAD: Hardcoded password, realistic high-entropy value
String password = "Xk9#mQ2vP$wL8nR4";

// BAD: Hardcoded API key, realistic high-entropy value
String api_key = "FAKE_TEST_xK9pQ2mN7vR4wL8yT3zJ6h";

// BAD: Hardcoded token, realistic high-entropy value
String auth_token = "eyJhbGciOiJIUzI1NiJ9.eyJ1c2VyIjoiYWRtaW4ifQ.aB3xY9zK2mN8pQ5";

    public void getUserData(Connection conn, javax.servlet.http.HttpServletRequest request) throws Exception {
    String userId = request.getParameter("id");
    Statement stmt = conn.createStatement();

    // BAD: SQL injection via string concatenation, userId genuinely originates from the HTTP request
    stmt.executeQuery("SELECT * FROM users WHERE id = " + userId);
}

    public String hashPassword(String password) throws Exception {
        // BAD: Using MD5 to hash a password, SHOULD be flagged by taint tracking
        MessageDigest md = MessageDigest.getInstance("MD5");
        byte[] hashed = md.digest(password.getBytes());
        return hashed.toString();
    }

    public String hashFileChecksum(String fileContent) throws Exception {
        // SAFE: Using MD5 for a file checksum, NOT a password, should NOT be flagged
        MessageDigest md = MessageDigest.getInstance("MD5");
        byte[] checksum = md.digest(fileContent.getBytes());
        return checksum.toString();
    }