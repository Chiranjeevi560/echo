// Echo's Android share receiver (D02-13). Another app's Share button sends ACTION_SEND with text; this activity has
// no UI, turns the text into an echo://share link and hands it to the app, which parses it and queues the capture
// in its offline outbox (src/shareInbox.ts). It never touches the network itself.
package app.echo.mobile.share

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle

class ShareReceiverActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val i = intent
    if (i?.action == Intent.ACTION_SEND && i.type?.startsWith("text/") == true) {
      val text = i.getStringExtra(Intent.EXTRA_TEXT).orEmpty().take(MAX_TEXT)
      val title = i.getStringExtra(Intent.EXTRA_SUBJECT).orEmpty().take(MAX_TITLE)
      if (text.isNotBlank()) {
        val link = Uri.Builder().scheme("echo").authority("share")
          .appendQueryParameter("text", text).appendQueryParameter("title", title).build()
        startActivity(Intent(Intent.ACTION_VIEW, link).setPackage(packageName)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
      }
    }
    finish()
  }

  private companion object {
    const val MAX_TEXT = 4000
    const val MAX_TITLE = 200
  }
}
