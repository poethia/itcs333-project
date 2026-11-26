# Verification — M1 authentication

Environment: PHP 8.4.27 with PDO SQLite; PHPUnit 11.5.19. The container had no PHP initially, so a private runtime was assembled without modifying project-provided code. PHPUnit was invoked with a temporary external bootstrap instead of Composer; the instructor test files were used unchanged.

- Instructor M1AuthTest.php: PASS — 4 tests, 13 assertions.
- Instructor integration suite, M1 real and all neighbors using instructor stubs: PASS — 2 tests, 20 assertions. This checks M1 compatibility with reference neighbors, not completed team implementations.
- Instructor degradation suite with catalog marked missing: PASS — 2 tests, 4 assertions.
- Provided PHP syntax and portable-SQL lint: PASS.
- JavaScript syntax: PASS (node --check).
- Seven JavaScript scenarios with mocked API: PASS — confirmation mismatch, successful registration, successful login, invalid credentials, unavailable service, unauthenticated account, and safe text display.
- Protected input directories and supplied schema/seed/router/shared app.js verified byte-for-byte unchanged. Runtime module-selection file removed before packaging.

Limitations: real-browser visual/end-to-end verification could not run because Chromium process sockets are blocked in this environment. Manual browser checks are listed in M1_GUIDE_AR.md. MySQL and PostgreSQL were not tested; SQLite is the verified grading target. Other real modules remain the instructor TODO placeholders.

No grades are guaranteed. Complete the actual team names/IDs and contribution log, run the supplied module test command locally after installing Composer dependencies, and review the implementation for the oral defence.
