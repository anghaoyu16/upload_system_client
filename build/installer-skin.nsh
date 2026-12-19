!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "欢迎使用 作业上传系统"
  !define MUI_WELCOMEPAGE_TEXT "本向导将引导您完成作业上传系统客户端的安装。$\r$\n$\r$\n点击“下一步”按钮继续安装。"
  !insertmacro MUI_PAGE_WELCOME
!macroend

!macro customInit
  SetCtlColors $HWNDPARENT "0x333333" "0xFFFFFF"
  SetCtlColors $mui.Header.Text "0x1D4ED8" "0xFFFFFF"
!macroend

!macro customHeader
  BrandingText "作业上传系统 v1.4.4"
!macroend