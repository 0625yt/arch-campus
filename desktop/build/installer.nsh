; The app registers archcampus:// for the current user when it starts; remove it on uninstall.
!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\archcampus"
!macroend
