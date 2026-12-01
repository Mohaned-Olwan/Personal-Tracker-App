package expo.modules.kaisms

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Settings and the offline queue, shared by the module and the background receiver. */
object SmsStore {
  private const val PREFS = "kai_sms"
  private const val MAX_QUEUE = 300

  fun norm(s: String?): String = (s ?: "").lowercase().replace(Regex("[^a-z0-9\\u0600-\\u06ff]"), "")

  private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun setConfig(ctx: Context, enabled: Boolean, senders: List<String>, postUrl: String?) {
    prefs(ctx).edit()
      .putBoolean("enabled", enabled)
      .putString("senders", JSONArray(senders.map { norm(it) }).toString())
      .putString("url", postUrl ?: "")
      .apply()
  }

  fun enabled(ctx: Context) = prefs(ctx).getBoolean("enabled", false)
  fun postUrl(ctx: Context): String? = prefs(ctx).getString("url", "")?.takeIf { it.isNotBlank() }

  fun wants(ctx: Context, sender: String?): Boolean {
    if (!enabled(ctx)) return false
    val arr = JSONArray(prefs(ctx).getString("senders", "[]"))
    val n = norm(sender)
    for (i in 0 until arr.length()) if (arr.getString(i) == n) return true
    return false
  }

  @Synchronized
  fun enqueue(ctx: Context, sender: String, body: String, at: Long) {
    val arr = JSONArray(prefs(ctx).getString("queue", "[]"))
    arr.put(JSONObject().put("sender", sender).put("body", body).put("at", at))
    val trimmed = JSONArray()
    val start = maxOf(0, arr.length() - MAX_QUEUE)
    for (i in start until arr.length()) trimmed.put(arr.get(i))
    prefs(ctx).edit().putString("queue", trimmed.toString()).apply()
  }

  @Synchronized
  fun drain(ctx: Context): List<Map<String, Any>> {
    val arr = JSONArray(prefs(ctx).getString("queue", "[]"))
    prefs(ctx).edit().putString("queue", "[]").apply()
    val out = ArrayList<Map<String, Any>>()
    for (i in 0 until arr.length()) {
      val o = arr.getJSONObject(i)
      out.add(mapOf("sender" to o.optString("sender"), "body" to o.optString("body"), "at" to o.optLong("at").toDouble()))
    }
    return out
  }
}
