export class FieldRenderCases {
  static readonly visible = [
    { fieldType: 'MultilineTextField', section: 'Manuscript Information' },
    { fieldType: 'DropdownField', section: 'Manuscript Type' },
    { fieldType: 'FileUploadField', section: 'File Upload' },
    { fieldType: 'RadioField', section: 'Details & Comments' },
    { fieldType: 'EditorField', section: 'Editor Preferences' },
    { fieldType: 'ReviewerSelectionField', section: 'Reviewer Suggestions' },
    { fieldType: 'AuthorSelectionField', section: 'Author Information' },
    { fieldType: 'FundingField', section: 'Funding Information' },
  ] as const;

  static readonly hidden = [
    { fieldType: 'ReviewField', locator: 'div.review-section' },
  ] as const;
}
