package expo.modules.kaisms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * New SMS from a sender the user picked: send it to Kai right away (personal link), or keep it
 * in a queue that the app sends the next time it opens. Messages from other senders are ignored.
 */
class SmsReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
    val parts = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return
    if (parts.isEmpty()) return
    val sender = parts[0].displayOriginatingAddress ?: parts[0].originatingAddress ?: return
    if (!SmsStore.wants(context, sender)) return
    val body = parts.joinToString("") { it.displayMessageBody ?: it.messageBody ?: "" }
    val at = parts[0].timestampMillis.takeIf { it > 0 } ?: System.currentTimeMillis()
    val url = SmsStore.postUrl(context)
    if (url == null) {
      SmsStore.enqueue(context, sender, body, at)
      return
    }
    val pending = goAsync()
    Thread {
      try {
        val payload = JSONObject().put("messages", JSONArray().put(JSONObject().put("sender", sender).put("body", body).put("at", at)))
        val c = URL(url).openConnection() as HttpURLConnection
        c.requestMethod = "POST"
        c.connectTimeout = 15000
        c.readTimeout = 30000
        c.doOutput = true
        c.setRequestProperty("Content-Type", "application/json")
        c.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
        val code = c.responseCode
        c.disconnect()
        if (code !in 200..299) SmsStore.enqueue(context, sender, body, at)
      } catch (e: Exception) {
        SmsStore.enqueue(context, sender, body, at)
      } finally {
        pending.finish()
      }
    }.start()
  }
}
