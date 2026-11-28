// Reads text from an image with Apple's on-device Vision framework and prints
// JSON: [{ "text": "...", "x": 0.1, "y": 0.2, "w": 0.3, "h": 0.02 }, ...]
// Positions are 0...1 with the origin at the TOP-LEFT of the image.
// Build: swiftc -O ocr-helper.swift -o bin/ocr-helper   (npm run build-ocr does this)

import Foundation
import AppKit
import Vision

func fail(_ message: String) -> Never {
    FileHandle.standardError.write((message + "\n").data(using: .utf8)!)
    exit(1)
}

func upscaled(_ image: CGImage, factor: CGFloat) -> CGImage {
    let width = Int(CGFloat(image.width) * factor)
    let height = Int(CGFloat(image.height) * factor)

    guard let context = CGContext(
        data: nil,
        width: width,
        height: height,
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else {
        return image
    }

    context.interpolationQuality = .high
    context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    return context.makeImage() ?? image
}

guard CommandLine.arguments.count > 1 else {
    fail("usage: ocr-helper <image file>")
}

let url = URL(fileURLWithPath: CommandLine.arguments[1])

guard let nsImage = NSImage(contentsOf: url),
      let original = nsImage.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    fail("Could not open image")
}

// Small game text reads more reliably when the image is enlarged first.
let source = original.width < 3200 ? upscaled(original, factor: 2) : original

let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
// Off so station codes such as "CRU-L5" are not "corrected".
request.usesLanguageCorrection = false

do {
    try VNImageRequestHandler(cgImage: source, options: [:]).perform([request])
} catch {
    fail("Text recognition failed: \(error.localizedDescription)")
}

var lines: [[String: Any]] = []

for observation in request.results ?? [] {
    guard let candidate = observation.topCandidates(1).first else { continue }
    let box = observation.boundingBox

    lines.append([
        "text": candidate.string,
        "x": Double(box.minX),
        "y": Double(1 - box.maxY),
        "w": Double(box.width),
        "h": Double(box.height)
    ])
}

do {
    let data = try JSONSerialization.data(withJSONObject: lines, options: [])
    FileHandle.standardOutput.write(data)
} catch {
    fail("Could not encode result")
}
