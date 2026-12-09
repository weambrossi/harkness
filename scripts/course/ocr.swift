// OCR page images with macOS's built-in Vision framework (no installs needed).
// Usage: swift scripts/course/ocr.swift page1.png page2.png ...
// Prints one JSON array of strings (the text of each image, in order).
import Foundation
import Vision
import AppKit

func ocr(_ path: String) -> String {
    guard let image = NSImage(contentsOfFile: path),
          let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else { return "" }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    let handler = VNImageRequestHandler(cgImage: cg, options: [:])
    try? handler.perform([request])
    let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    return lines.joined(separator: "\n")
}

let texts = CommandLine.arguments.dropFirst().map(ocr)
let data = try! JSONSerialization.data(withJSONObject: Array(texts), options: [])
FileHandle.standardOutput.write(data)
