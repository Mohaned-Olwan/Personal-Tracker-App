package expo.modules.kaisms

import android.provider.Telephony
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class KaiSmsModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("KaiSms")

    /** Who has texted you in the last [days] days, busiest first, so the user can tick their bank(s). */
    AsyncFunction("listSenders") { days: Int ->
      val since = System.currentTimeMillis() - days.toLong() * 86_400_000L
      val stats = LinkedHashMap<String, MutableMap<String, Any>>()
      context.contentResolver.query(
        Telephony.Sms.Inbox.CONTENT_URI,
        arrayOf(Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE),
        "${Telephony.Sms.DATE} > ?", arrayOf(since.toString()), "${Telephony.Sms.DATE} DESC"
      )?.use { c ->
        var n = 0
        while (c.moveToNext() && n < 5000) {
          n++
          val addr = c.getString(0) ?: continue
          val s = stats.getOrPut(addr) { mutableMapOf("address" to addr, "count" to 0, "last" to c.getLong(2).toDouble(), "sample" to (c.getString(1) ?: "").take(90)) }
          s["count"] = (s["count"] as Int) + 1
        }
      }
      stats.values.sortedByDescending { it["count"] as Int }.take(150)
    }

    /** Messages from the chosen senders since [sinceMs]. */
    AsyncFunction("readMessages") { senders: List<String>, sinceMs: Double ->
      val wanted = senders.map { SmsStore.norm(it) }.toSet()
      val out = ArrayList<Map<String, Any>>()
      context.contentResolver.query(
        Telephony.Sms.Inbox.CONTENT_URI,
        arrayOf(Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE),
        "${Telephony.Sms.DATE} > ?", arrayOf(sinceMs.toLong().toString()), "${Telephony.Sms.DATE} ASC"
      )?.use { c ->
        while (c.moveToNext() && out.size < 1000) {
          val addr = c.getString(0) ?: continue
          if (SmsStore.norm(addr) !in wanted) continue
          out.add(mapOf("sender" to addr, "body" to (c.getString(1) ?: ""), "at" to c.getLong(2).toDouble()))
        }
      }
      out
    }

    Function("setConfig") { enabled: Boolean, senders: List<String>, postUrl: String? ->
      SmsStore.setConfig(context, enabled, senders, postUrl)
    }

    AsyncFunction("drainQueue") {
      SmsStore.drain(context)
    }
  }
}
