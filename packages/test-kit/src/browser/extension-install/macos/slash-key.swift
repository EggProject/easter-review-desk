import Carbon

// Cua sends the physical slash key. On a Hungarian layout this produces a dash.
let source = TISCopyCurrentKeyboardLayoutInputSource().takeRetainedValue()
guard let raw = TISGetInputSourceProperty(source, kTISPropertyUnicodeKeyLayoutData) else {
    exit(EXIT_FAILURE)
}
let data = Unmanaged<CFData>.fromOpaque(raw).takeUnretainedValue()
let layout = UnsafeRawPointer(CFDataGetBytePtr(data)!).assumingMemoryBound(to: UCKeyboardLayout.self)
var state: UInt32 = 0
var length = 0
var character: UniChar = 0
let result = UCKeyTranslate(layout, UInt16(kVK_ANSI_Slash), UInt16(kUCKeyActionDown), 0,
                            UInt32(LMGetKbdType()), 0, &state, 1, &length, &character)
guard result == noErr, length == 1, character == Unicode.Scalar("/").value else {
    print("unsupported")
    exit(EXIT_SUCCESS)
}
print("slash")
