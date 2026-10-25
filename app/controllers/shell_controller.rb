class ShellController < ApplicationController
  def show
    document = Rails.root.join("public/app/index.html").read
    render html: document.sub("<!--rails-csrf-->", helpers.csrf_meta_tags).html_safe
  end
end
