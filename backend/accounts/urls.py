from django.urls import path

from .views import (
    RegisterView,
    LoginView,
    CurrentUserView,
    LogoutView,
    ScopedTokenRefreshView,
)

urlpatterns = [
    path(
        "register/",
        RegisterView.as_view(),
        name="register"
    ),
    path(
        "login/",
        LoginView.as_view(),
        name="login"
    ),
    path(
        "token/refresh/",
        ScopedTokenRefreshView.as_view(),
        name="token_refresh"
    ),
    path(
        "me/",
        CurrentUserView.as_view(),
        name="current_user"
    ),
    path(
        "logout/",
        LogoutView.as_view(),
        name="logout"
    ),
]