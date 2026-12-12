package app.bizbizeriders.android;

import org.junit.Test;
import static org.junit.Assert.*;

public class RidersAlertsTest {
    @Test public void inviteExpiresAndLongLivedInvalidPayloadsCannotRing() {
        long now=1000000;
        assertTrue(RidersAlerts.active(now+45000,now));
        assertFalse(RidersAlerts.active(now,now));
        assertFalse(RidersAlerts.active(now-1,now));
        assertFalse(RidersAlerts.active(now+60001,now));
        assertEquals(0,RidersAlerts.expiration(null));
        assertEquals(0,RidersAlerts.expiration("not-a-timestamp"));
    }
    @Test public void notificationTargetsAreRestricted() {
        assertTrue(RidersAlerts.callId("call_abcd-efgh"));
        assertFalse(RidersAlerts.callId("https://example.org"));
        assertFalse(RidersAlerts.callId("call_foo"));
        assertFalse(RidersAlerts.callId(null));
        assertTrue(RidersAlerts.chatId("dm_first_second"));
        assertFalse(RidersAlerts.chatId("dm_first?second"));
    }
}
