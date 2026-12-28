package com.rakazo.pdfview

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** A PDF drawn with the system PdfRenderer; Android's WebView cannot show one. */
class TamamPdfViewModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("TamamPdfView")

    View(TamamPdfView::class) {
      Events("onLoadError")
      Prop("uri") { view: TamamPdfView, uri: String -> view.load(uri) }
      OnViewDestroys { view: TamamPdfView -> view.release() }
    }
  }
}
