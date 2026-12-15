extends RefCounted
## Counts checks and prints the failures of a suite.

var checks := 0
var failures := 0
var suite := ""


func check(ok: bool, message: String) -> void:
	checks += 1
	if not ok:
		failures += 1
		printerr("FAIL [", suite, "] ", message)


func near(a: float, b: float, tol: float, message: String) -> void:
	check(absf(a - b) <= tol, "%s (got %f, want %f +- %f)" % [message, a, b, tol])
