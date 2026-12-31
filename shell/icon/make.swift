// make.swift <picture.svg> <out.icns>: puts the picture into the Mac's icon shape at every size.
import AppKit
import SwiftUI

let art = NSImage(contentsOfFile: CommandLine.arguments[1])!, out = CommandLine.arguments[2]
// Not 16 and 32 at a scale of 1: with those there, macOS puts the icon on a grey tile wherever it is 32 points or less on a screen that isn’t Retina. Without them it takes these.
let set = FileManager.default.temporaryDirectory.appending(path: "Homebase.iconset")
try? FileManager.default.removeItem(at: set)
try FileManager.default.createDirectory(at: set, withIntermediateDirectories: true)
for (points, scale) in [(16, 2), (32, 2), (128, 1), (128, 2), (256, 1), (256, 2), (512, 1), (512, 2)] {
    let px = points * scale, k = CGFloat(px) / 1024
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    let context = NSGraphicsContext(bitmapImageRep: rep)!, cg = context.cgContext
    NSGraphicsContext.current = context
    context.imageInterpolation = .high
    let box = CGRect(x: 100 * k, y: 100 * k, width: 824 * k, height: 824 * k)
    let shape = RoundedRectangle(cornerRadius: 185 * k, style: .continuous).path(in: box).cgPath
    cg.saveGState()
    cg.setShadow(offset: CGSize(width: 0, height: -10 * k), blur: 22 * k, color: NSColor.black.withAlphaComponent(0.35).cgColor)
    cg.addPath(shape)
    cg.setFillColor(NSColor(srgbRed: 0.1, green: 0.12, blue: 0.27, alpha: 1).cgColor)
    cg.fillPath()
    cg.restoreGState()
    cg.addPath(shape)
    cg.clip()
    art.draw(in: box)
    try rep.representation(using: .png, properties: [:])!.write(to: set.appending(path: "icon_\(points)x\(points)\(scale == 2 ? "@2x" : "").png"))
}
let make = Process()
make.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
make.arguments = ["-c", "icns", set.path, "-o", out]
try make.run()
make.waitUntilExit()
exit(make.terminationStatus)
