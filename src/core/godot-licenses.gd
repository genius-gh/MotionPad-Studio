extends SceneTree
## Writes the engine's licence and third-party notices, as compiled into this Godot build, to
## the path after "--". `mpstudio build` runs it when game.json sets build.engineLicenses.


func _init() -> void:
	var args := OS.get_cmdline_user_args()
	var out := PackedStringArray()
	out.append("Godot Engine %s\n" % Engine.get_version_info().string)
	out.append(Engine.get_license_text())
	out.append("\n---------------------------------------------------------------------------\n")
	out.append("Third-party components compiled into Godot Engine\n")
	for info in Engine.get_copyright_info():
		out.append("\nComponent: %s\n" % info.name)
		for part in info.parts:
			if part.files.size() > 0:
				out.append("  Files: %s\n" % ", ".join(part.files))
			for c in part.copyright:
				out.append("  Copyright: %s\n" % c)
			out.append("  License: %s\n" % part.license)
	out.append("\n---------------------------------------------------------------------------\nLicense texts\n")
	var licenses := Engine.get_license_info()
	for name in licenses:
		out.append("\nLicense: %s\n\n%s\n" % [name, licenses[name]])
	var f := FileAccess.open(args[0], FileAccess.WRITE)
	f.store_string("".join(out))
	f.close()
	quit(0)
