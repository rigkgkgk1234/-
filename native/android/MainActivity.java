package com.ashnames.game;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

// 안드로이드 앱 화면 (빌드할 때 Capacitor가 만든 MainActivity 대신 씀)
// - 전체화면: 상태 표시줄 · 내비게이션 바를 숨기고, 앱으로 돌아오거나 알림창을 내렸다
//   올려도 다시 숨김 (화면 가장자리를 쓸면 잠깐 보였다가 저절로 사라짐)
// - 켜자마자 소리: 화면을 누르기 전에도 소리를 낼 수 있게
// - 길게 눌러도 진동하지 않게
public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    if (getBridge() != null) {
      WebView wv = getBridge().getWebView();
      wv.getSettings().setMediaPlaybackRequiresUserGesture(false);
      wv.setHapticFeedbackEnabled(false);
      wv.setLongClickable(false);
      wv.setOnLongClickListener(v -> true);
    }
    hideSystemBars();
  }

  @Override
  public void onResume() {
    super.onResume();
    hideSystemBars();
  }

  @Override
  public void onWindowFocusChanged(boolean hasFocus) {
    super.onWindowFocusChanged(hasFocus);
    if (hasFocus) hideSystemBars();
  }

  private void hideSystemBars() {
    WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
    WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
    c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    c.hide(WindowInsetsCompat.Type.systemBars());
  }
}
