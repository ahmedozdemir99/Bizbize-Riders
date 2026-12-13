package app.bizbizeriders.android;

/** Plain JVM test for proximity gating; does not need a device or Android instrumentation. */
public final class RidersCallProximityPolicyTest {
    public static void main(String[] args) {
        for (int state = 0; state < 16; state++) {
            boolean voice = (state & 1) != 0;
            boolean communicating = (state & 2) != 0;
            boolean earpiece = (state & 4) != 0;
            boolean external = (state & 8) != 0;
            boolean allowed = RidersCallAudio.shouldUseProximity(voice, communicating, earpiece, external);
            if (allowed != (state == 7)) throw new AssertionError("Unexpected proximity outcome for state " + state);
        }
        System.out.println("PASS: proximity is restricted to an active voice call on the earpiece without a headset");
    }
}
