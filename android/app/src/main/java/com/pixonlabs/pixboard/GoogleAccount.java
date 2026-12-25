package com.pixonlabs.pixboard;

import android.accounts.Account;
import android.app.Activity;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;
import java.util.Collections;

/**
 * Google sign-in through Play services, which keeps the lasting key. Google knows the app by its package
 * and signing key, so no client id appears here. The screens' half is src/web/platform/google.ts
 */
@CapacitorPlugin(name = "GoogleAccount")
public class GoogleAccount extends Plugin {

    private static final Scope DRIVE = new Scope("https://www.googleapis.com/auth/drive.appdata");

    private ActivityResultLauncher<IntentSenderRequest> dialog;
    private PluginCall waiting;

    @Override
    public void load() {
        dialog = getActivity().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), result -> {
            PluginCall call = waiting;
            waiting = null;
            if (call == null) return;
            if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
                call.reject("Signing in was cancelled");
                return;
            }
            try {
                answer(call, Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(result.getData()).getAccessToken());
            } catch (Exception e) {
                call.reject("Signing in failed: " + e.getMessage(), e);
            }
        });
    }

    private AuthorizationRequest.Builder request() {
        return AuthorizationRequest.builder().setRequestedScopes(Collections.singletonList(DRIVE));
    }

    private void answer(PluginCall call, String token) {
        call.resolve(new JSObject().put("token", token == null ? JSObject.NULL : token));
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        Identity.getAuthorizationClient(getActivity())
            .authorize(request().setPrompt(AuthorizationRequest.Prompt.SELECT_ACCOUNT).build())
            .addOnSuccessListener((AuthorizationResult result) -> {
                if (!result.hasResolution()) {
                    answer(call, result.getAccessToken());
                    return;
                }
                if (waiting != null) waiting.reject("Signing in was cancelled");
                waiting = call;
                dialog.launch(new IntentSenderRequest.Builder(result.getPendingIntent().getIntentSender()).build());
            })
            .addOnFailureListener(e -> call.reject("Signing in failed: " + e.getMessage(), e));
    }

    /** A token without asking the person, or null when Android would have to ask. */
    @PluginMethod
    public void token(PluginCall call) {
        String refused = call.getString("refused");
        if (refused == null) {
            silent(call);
            return;
        }
        Identity.getAuthorizationClient(getActivity())
            .clearToken(ClearTokenRequest.builder().setToken(refused).build())
            .addOnSuccessListener(done -> silent(call))
            .addOnFailureListener(e -> call.reject(e.getMessage(), e));
    }

    private void silent(PluginCall call) {
        Account account = new Account(call.getString("email", ""), "com.google");
        Identity.getAuthorizationClient(getActivity())
            .authorize(request().setAccount(account).build())
            .addOnSuccessListener(result -> answer(call, result.hasResolution() ? null : result.getAccessToken()))
            .addOnFailureListener(e -> call.reject(e.getMessage(), e));
    }
}
